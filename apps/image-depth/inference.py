import numpy as np
from PIL import Image

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def pixels(image, size, sample):
    return (np.asarray(image.convert("RGB").resize(size, sample), dtype=np.float32) / 255 - MEAN) / STD


def _box_filter(arr, r):
    h, w = arr.shape
    padded = np.pad(arr, ((r, r), (r, r)), mode="edge")
    cs = np.cumsum(padded, axis=0, dtype=np.float64)
    cs = np.vstack([np.zeros((1, cs.shape[1]), dtype=np.float64), cs])
    v = cs[2 * r + 1 : 2 * r + 1 + h] - cs[:h]
    cs2 = np.cumsum(v, axis=1, dtype=np.float64)
    cs2 = np.hstack([np.zeros((cs2.shape[0], 1), dtype=np.float64), cs2])
    out = cs2[:, 2 * r + 1 : 2 * r + 1 + w] - cs2[:, :w]
    return (out / ((2 * r + 1) ** 2)).astype(np.float32)


def _guided_filter(guide, src, r=6, eps=1e-3):
    mean_i = _box_filter(guide, r)
    mean_p = _box_filter(src, r)
    corr_i = _box_filter(guide * guide, r)
    corr_ip = _box_filter(guide * src, r)
    var_i = np.maximum(corr_i - mean_i * mean_i, 0.0)
    cov_ip = corr_ip - mean_i * mean_p
    a = cov_ip / (var_i + eps)
    b = mean_p - a * mean_i
    return (_box_filter(a, r) * guide + _box_filter(b, r)).astype(np.float32)


def _depth_pro2_tile(tile_rgb, session):
    tw, th = tile_rgb.size
    scale = min(640 / tw, 480 / th)
    rw, rh = max(1, round(tw * scale)), max(1, round(th * scale))
    resized = tile_rgb.resize((rw, rh), Image.Resampling.BICUBIC)
    canvas = np.zeros((480, 640, 3), dtype=np.float32)
    x0, y0 = (640 - rw) // 2, (480 - rh) // 2
    arr = np.asarray(resized, dtype=np.float32) / 255.0
    canvas[y0 : y0 + rh, x0 : x0 + rw] = arr
    # Replicate edge pixels into letterbox margins to avoid artificial border depth drops.
    if y0 > 0:
        canvas[:y0, x0 : x0 + rw] = arr[0:1]
    if y0 + rh < 480:
        canvas[y0 + rh :, x0 : x0 + rw] = arr[-1:]
    if x0 > 0:
        canvas[:, :x0] = canvas[:, x0 : x0 + 1]
    if x0 + rw < 640:
        canvas[:, x0 + rw :] = canvas[:, x0 + rw - 1 : x0 + rw]
    tensor = canvas.transpose(2, 0, 1)[None]
    z_depth = session.run(None, {"pixel_values": tensor})[0][0][y0 : y0 + rh, x0 : x0 + rw]
    finite = z_depth[np.isfinite(z_depth)]
    far = float(np.max(finite)) if finite.size else 100.0
    z_clean = np.where(np.isfinite(z_depth), z_depth, far)
    disparity = (1.0 / np.clip(z_clean, 0.05, max(1.0, far))).astype(np.float32)
    if (rw, rh) != (tw, th):
        disparity = np.asarray(Image.fromarray(disparity).resize((tw, th), Image.Resampling.BILINEAR), dtype=np.float32)
    return disparity


def depth_map(image, session, depth_model="depth-anything-v2"):
    rgb = image.convert("RGB")
    w, h = rgb.size
    if depth_model.startswith("depth-pro-2"):
        global_disp = _depth_pro2_tile(rgb, session)
        if w <= 640 and h <= 480:
            raw = global_disp
        else:
            # Align each tile's scale/shift to the global 1-pass depth so background depth stays consistent across tiles.
            tw, th = min(w, 640), min(h, 480)
            xs = [0] if w <= tw else sorted({*range(0, w - tw, max(1, int(tw * 0.75))), w - tw})
            ys = [0] if h <= th else sorted({*range(0, h - th, max(1, int(th * 0.75))), h - th})
            acc = np.zeros((h, w), dtype=np.float64)
            wsum = np.zeros((h, w), dtype=np.float64)
            wx = np.hanning(tw + 2)[1:-1][None, :] if len(xs) > 1 else np.ones((1, tw))
            wy = np.hanning(th + 2)[1:-1][:, None] if len(ys) > 1 else np.ones((th, 1))
            win = (wy * wx).astype(np.float64) + 1e-3
            for y0 in ys:
                for x0 in xs:
                    tile = rgb.crop((x0, y0, x0 + tw, y0 + th))
                    pred = _depth_pro2_tile(tile, session)
                    ref = global_disp[y0 : y0 + th, x0 : x0 + tw]
                    p_flat = pred.ravel().astype(np.float64)
                    r_flat = ref.ravel().astype(np.float64)
                    p_mean, r_mean = p_flat.mean(), r_flat.mean()
                    var_p = float(np.mean((p_flat - p_mean) ** 2))
                    if var_p > 1e-10:
                        a = float(np.mean((p_flat - p_mean) * (r_flat - r_mean))) / var_p
                        a = float(np.clip(a, 0.2, 5.0))
                        b = float(r_mean - a * p_mean)
                        aligned = (a * pred + b).astype(np.float32)
                    else:
                        aligned = (pred - p_mean + r_mean).astype(np.float32)
                    acc[y0 : y0 + th, x0 : x0 + tw] += aligned * win
                    wsum[y0 : y0 + th, x0 : x0 + tw] += win
            raw = (acc / np.maximum(wsum, 1e-6)).astype(np.float32)
    else:
        size = tuple(max(14, round(518 * side / max(image.size) / 14) * 14) for side in image.size)
        tensor = pixels(image, size, Image.Resampling.BICUBIC).transpose(2, 0, 1)[None]
        depth = session.run(None, {"pixel_values": tensor})[0][0]
        raw = np.asarray(Image.fromarray(depth).resize(image.size, Image.Resampling.BILINEAR), dtype=np.float32)

    guide = np.asarray(rgb.convert("L"), dtype=np.float32) / 255.0
    refined = _guided_filter(guide, raw, r=3, eps=2e-4)
    return refined


def depth_edge_map(depth_f32):
    # Compute edges directly on float32 log-depth before any 8-bit quantization.
    log_d = np.log1p(np.maximum(depth_f32, 0.0).astype(np.float32))
    gy, gx = np.gradient(log_d)
    mag = np.hypot(gx, gy)
    scale = float(np.quantile(mag, 0.995))
    if scale <= 1e-7:
        return np.zeros(depth_f32.shape, dtype=np.uint8)
    norm = np.clip(mag / scale, 0.0, 1.0)
    return (np.power(norm, 0.75) * 255.0).astype(np.uint8)


def objects(image, encoder, decoder):
    scale = 1024 / max(image.size)
    width, height = (max(1, round(side * scale)) for side in image.size)
    tensor = np.zeros((1024, 1024, 3), dtype=np.float32)
    tensor[:height, :width] = pixels(image, (width, height), Image.Resampling.BILINEAR)
    embedding = encoder.run(None, {"pixel_values": tensor.transpose(2, 0, 1)[None]})
    positions = np.linspace(.10, .90, 7)
    points = np.array([(x * width, y * height) for y in positions for x in positions], dtype=np.float32)
    candidates = []
    for start in range(0, len(points), 4):
        batch = points[start:start + 4]
        scores, masks = decoder.run(None, {
            "input_points": batch[None, :, None, :],
            "input_labels": np.ones((1, len(batch), 1), dtype=np.int64),
            "image_embeddings": embedding[0],
            "image_positional_embeddings": embedding[1],
        })
        for point, quality, variants in zip(batch, scores[0], masks[0]):
            best = np.argmax(quality)
            if quality[best] < .80:
                continue
            logits = Image.fromarray(variants[best]).resize((1024, 1024), Image.Resampling.BILINEAR)
            mask = np.asarray(logits.crop((0, 0, width, height)).resize(image.size, Image.Resampling.BILINEAR))
            area = np.count_nonzero(mask > 0)
            x, y = (min(side - 1, int(value / scale)) for value, side in zip(point, image.size))
            if mask[y, x] > 0 and .004 < area / mask.size < .90 and np.count_nonzero(mask > 1) / max(1, np.count_nonzero(mask > -1)) > .82:
                candidates.append((quality[best], area, mask > 0))
    selected = []
    for _, area, mask in sorted(candidates, key=lambda item: item[0], reverse=True):
        if all(np.count_nonzero(mask & other) / np.count_nonzero(mask | other) < .72 for _, other in selected):
            selected.append((area, mask))
    return sorted(selected, key=lambda item: item[0], reverse=True)


def refine_foreground_edges(image, depth, layers, ids):
    # Include both top depth layer and SAM-detected foreground subjects so vertical objects don't lose their bottom tip.
    fg = (layers == 1) | ((ids > 0) & (layers <= 2))
    if not np.any(fg) or np.all(fg):
        return layers, ids, depth
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
    gray = np.asarray(image.convert("L"), dtype=np.float32) / 255.0
    h, w = gray.shape
    bg_mask = depth <= np.quantile(depth, 0.35)
    if np.count_nonzero(bg_mask) < 64:
        return layers, ids, depth
    global_bg = np.median(rgb[bg_mask], axis=0)
    row_bg = np.empty((h, 3), dtype=np.float32)
    for y in range(h):
        m = bg_mask[y]
        row_bg[y] = np.median(rgb[y, m], axis=0) if np.count_nonzero(m) >= 16 else global_bg
    pad = np.pad(row_bg, ((15, 15), (0, 0)), mode="edge")
    cs = np.cumsum(pad, axis=0, dtype=np.float64)
    cs = np.vstack([np.zeros((1, 3)), cs])
    smooth_bg = ((cs[31 : 31 + h] - cs[:h]) / 31.0).astype(np.float32)
    bg_diff = np.linalg.norm(rgb - smooth_bg[:, None, :], axis=2)
    bg_vals = bg_diff[bg_mask]
    bg_med = float(np.median(bg_vals))
    bg_mad = float(np.median(np.abs(bg_vals - bg_med))) * 1.4826
    # Only apply aggressive micro-protrusion recovery when the deep background is fairly uniform.
    if bg_mad > 0.08:
        return layers, ids, depth
    thresh = max(bg_med + 4.0 * bg_mad, 0.022)
    fg_f = fg.astype(np.float32)
    band = (_box_filter(fg_f, 18) > 0.001) & (~(_box_filter(fg_f, 2) > 0.999))
    gy, gx = np.gradient(gray)
    grad = np.hypot(gx, gy)
    grad_thresh = max(float(np.quantile(grad[bg_mask], 0.98)) * 1.6, 0.015)
    refined_fg = fg | (band & ((bg_diff > thresh) | (grad > grad_thresh)))

    connected = fg.copy()
    cur_ids = ids.copy()
    out_depth = depth.copy()
    fg_floor = float(np.quantile(depth[fg], 0.25))
    for _ in range(20):
        neighbor = (_box_filter(connected.astype(np.float32), 1) > 0.05) & refined_fg & (~connected)
        if not np.any(neighbor):
            break
        # Propagate object id and foreground depth from 4-neighbors so both layers and depth map keep micro-edges.
        best_d = np.where(neighbor, np.maximum(out_depth, fg_floor), out_depth)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_id = np.roll(cur_ids, shift=(dy, dx), axis=(0, 1))
            shifted_d = np.roll(out_depth, shift=(dy, dx), axis=(0, 1))
            shifted_fg = np.roll(connected, shift=(dy, dx), axis=(0, 1))
            fill_id = neighbor & (cur_ids == 0) & (shifted_id > 0)
            cur_ids[fill_id] = shifted_id[fill_id]
            take_d = neighbor & shifted_fg & (shifted_d > best_d)
            best_d[take_d] = shifted_d[take_d]
        out_depth[neighbor] = best_d[neighbor]
        connected |= neighbor
    out_layers = layers.copy()
    out_layers[connected & (~fg)] = 1
    return out_layers, cur_ids, out_depth


def inspection_edge_map(original):
    """High-resolution uniform-background subtraction + subpixel gradient + alpha matting (no AI)."""
    import time
    t0 = time.perf_counter()
    image = original.convert("RGBA")
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
    gray = np.asarray(image.convert("L"), dtype=np.float32) / 255.0
    h, w = gray.shape

    # 1. Estimate background from lower/outer margins where background dominates (avoid top fixture edges).
    margin = max(8, min(w, h) // 25)
    border_mask = np.zeros((h, w), dtype=bool)
    border_mask[-margin:, :] = True
    border_mask[h // 2 :, :margin] = True
    border_mask[h // 2 :, -margin:] = True
    border_vals = rgb[border_mask]
    global_bg = np.median(border_vals, axis=0)

    # Row-wise background profile using smooth/non-extreme pixels (handles vertical lighting gradients without mixing bright fixtures).
    border_dist = np.linalg.norm(rgb - global_bg[None, None, :], axis=2)
    bg_seed = border_dist < max(float(np.quantile(border_dist[border_mask], 0.95)) * 2.5, 0.14)
    # Vectorized row profile on 4x downsampled columns for speed.
    row_bg = np.repeat(global_bg[None, :], h, axis=0)
    rgb_s = rgb[:, ::4, :]
    seed_s = bg_seed[:, ::4]
    valid_rows = np.count_nonzero(seed_s, axis=1) >= 4
    if np.any(valid_rows):
        masked = np.where(seed_s[valid_rows, :, None], rgb_s[valid_rows], np.nan)
        row_bg[valid_rows] = np.nanmedian(masked, axis=1).astype(np.float32)
    pad = np.pad(row_bg, ((15, 15), (0, 0)), mode="edge")
    cs = np.cumsum(pad, axis=0, dtype=np.float64)
    cs = np.vstack([np.zeros((1, 3)), cs])
    smooth_bg = ((cs[31 : 31 + h] - cs[:h]) / 31.0).astype(np.float32)

    bg_diff = np.linalg.norm(rgb - smooth_bg[:, None, :], axis=2)
    noise_vals = bg_diff[border_mask & bg_seed]
    med = float(np.median(noise_vals)) if noise_vals.size else 0.0
    mad = float(np.median(np.abs(noise_vals - med))) * 1.4826 if noise_vals.size else 0.01
    low_t = max(med + 3.0 * mad, 0.016)
    high_t = max(med + 7.0 * mad, 0.05)

    t1 = time.perf_counter()
    # 2. Subpixel gradient on float32 grayscale + hysteresis connectivity from strong foreground seeds.
    gy, gx = np.gradient(gray)
    grad = np.hypot(gx, gy)
    grad_noise = grad[bg_seed]
    g_med = float(np.median(grad_noise)) if grad_noise.size else 0.0
    g_mad = float(np.median(np.abs(grad_noise - g_med))) * 1.4826 if grad_noise.size else 0.005
    grad_t = max(g_med + 4.0 * g_mad, 0.012)

    from PIL import ImageFilter

    strong_fg = bg_diff > high_t
    cand_fg = strong_fg | (bg_diff > low_t) | (grad > grad_t)
    # Close tiny interior specular highlights inside strong foreground using fast C MaxFilter.
    strong_im = Image.fromarray(strong_fg.astype(np.uint8) * 255)
    fg_closed = np.asarray(strong_im.filter(ImageFilter.MaxFilter(5))) > 0
    connected = strong_fg | (fg_closed & cand_fg)
    conn_im = Image.fromarray(connected.astype(np.uint8) * 255)
    for _ in range(16):
        dil = np.asarray(conn_im.filter(ImageFilter.MaxFilter(3))) > 0
        nxt = dil & cand_fg
        if np.array_equal(nxt, connected):
            break
        connected = nxt
        conn_im = Image.fromarray(connected.astype(np.uint8) * 255)

    # Fast 4x-downsampled numpy 4-neighbor flood-fill from true background borders only.
    outer_edge = np.zeros((h, w), dtype=bool)
    outer_edge[-4:, :] = True
    outer_edge[h // 2 :, :4] = True
    outer_edge[h // 2 :, -4:] = True
    bg_seed_border = outer_edge & (~strong_fg) & (bg_diff < low_t * 1.5)
    conn_s = connected[::4, ::4]
    ext_s = bg_seed_border[::4, ::4] & (~conn_s)
    free_s = ~conn_s
    sh, sw = conn_s.shape
    for _ in range(sh + sw):
        step = ext_s.copy()
        step[1:, :] |= ext_s[:-1, :]
        step[:-1, :] |= ext_s[1:, :]
        step[:, 1:] |= ext_s[:, :-1]
        step[:, :-1] |= ext_s[:, 1:]
        step &= free_s
        if np.array_equal(step, ext_s):
            break
        ext_s = step
    fg_coarse = np.asarray(Image.fromarray((~ext_s).astype(np.uint8) * 255).resize((w, h), Image.Resampling.NEAREST)) > 0
    # Refine 4px outer contour at full 1x resolution without ever punching holes inside the object.
    fg_c_im = Image.fromarray(fg_coarse.astype(np.uint8) * 255)
    outer_band = (np.asarray(fg_c_im.filter(ImageFilter.MaxFilter(9))) > 0) & (~(np.asarray(fg_c_im.filter(ImageFilter.MinFilter(9))) > 0))
    fg_mask = (fg_coarse & (~outer_band)) | (outer_band & connected)

    # 3. Continuous alpha matting strictly along the 1px outer contour; keep all interior pixels 100% opaque.
    eroded = np.asarray(Image.fromarray(fg_mask.astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3))) > 0
    boundary = fg_mask & (~eroded)
    alpha_f = np.where(fg_mask, 1.0, 0.0).astype(np.float32)
    edge_alpha = np.clip((bg_diff - low_t) / max(high_t - low_t, 1e-4), 0.2, 1.0)
    alpha_f[boundary] = np.maximum(edge_alpha[boundary], np.clip(grad[boundary] / max(grad_t * 2.0, 1e-4), 0.2, 1.0))
    alpha_u8 = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)

    # Edge map from float32 gradient masked to foreground boundary.
    edge_scale = max(float(np.quantile(grad[fg_mask], 0.99)) if np.any(fg_mask) else 0.1, 1e-4)
    edge_u8 = np.clip(np.power(np.clip(grad / edge_scale, 0.0, 1.0), 0.7) * 255.0, 0, 255).astype(np.uint8)

    layers = np.where(fg_mask, 1, 3).astype(np.uint8)
    ids = np.where(fg_mask, 1, 0).astype(np.uint8)
    depth_vis = alpha_u8
    img_map = Image.fromarray(np.stack((layers, ids, depth_vis), axis=-1))
    t2 = time.perf_counter()
    timings = {
        "depthMs": round((t1 - t0) * 1000),
        "refineMs": round((t2 - t1) * 1000),
    }
    return img_map, Image.fromarray(edge_u8), Image.fromarray(alpha_u8), timings


def layer_map(original, sessions, depth_model="depth-anything-v2", return_details=False):
    import time
    t0 = time.perf_counter()
    image = original.copy()
    depth = depth_map(image, sessions[0], depth_model)
    t1 = time.perf_counter()
    subject_masks = objects(image, *sessions[1:])
    t2 = time.perf_counter()
    cuts = np.quantile(depth, [.33, .67])
    layers = (3 - np.searchsorted(cuts, depth)).astype(np.uint8)
    ids = np.zeros(depth.shape, dtype=np.uint8)
    for index, (_, mask) in enumerate(subject_masks, start=1):
        visible = mask & (np.asarray(image.getchannel("A")) > 0)
        if np.any(visible):
            layers[visible] = 3 - np.searchsorted(cuts, np.median(depth[visible]))
            ids[visible] = index
    layers, ids, depth = refine_foreground_edges(image, depth, layers, ids)
    edge = depth_edge_map(depth)
    t3 = time.perf_counter()
    lo, hi = np.quantile(depth, [.02, .98])
    span = max(float(hi - lo), 1e-6)
    depth_u8 = np.clip((depth - lo) / span * 255.0, 0, 255).astype(np.uint8)
    img_map = Image.fromarray(np.stack((layers, ids, depth_u8), axis=-1))
    if return_details:
        timings = {
            "depthMs": round((t1 - t0) * 1000),
            "samMs": round((t2 - t1) * 1000),
            "refineMs": round((t3 - t2) * 1000),
        }
        return img_map, depth, Image.fromarray(edge), timings
    return img_map
