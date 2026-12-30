use super::*;

// Imported cards are paused. Validate the explicit graph independently of the parent tree.
fn visit(i: usize, edges: &[Vec<usize>], state: &mut [u8]) -> Result<()> {
    match state[i] {
        1 => return Err(Invalid),
        2 => return Ok(()),
        _ => state[i] = 1,
    }
    for &dep in &edges[i] { visit(dep, edges, state)?; }
    state[i] = 2;
    Ok(())
}

pub(super) fn apply(rows: &mut [V], index: &HashMap<&str, usize>) -> Result<()> {
    let lookup = |id: &V| index.get(id.as_str().ok_or(Invalid)?).copied().ok_or(Invalid);
    let mut parents = vec![Vec::new(); rows.len()];
    let mut edges = Vec::new();
    for (i, row) in rows.iter().enumerate() {
        let mut current = row;
        while current["parentId"] != "" {
            let parent = lookup(&current["parentId"])?;
            if parents[i].len() >= rows.len() { return Err(Invalid); }
            parents[i].push(parent);
            current = &rows[parent];
        }
        edges.push(row["after"].as_array().ok_or(Invalid)?.iter().map(lookup).collect::<Result<Vec<_>>>()?);
    }
    let mut state = vec![0; rows.len()];
    for i in 0..rows.len() { visit(i, &edges, &mut state)?; }

    let mut order: Vec<_> = (0..rows.len()).collect();
    order.sort_unstable_by_key(|&i| parents[i].len());
    for i in order {
        let Some(&p) = parents[i].first() else { continue };
        if rows[i]["version"] == "" { rows[i]["version"] = rows[p]["version"].clone(); }
        if let Some(scope) = rows[p].get("writePaths") {
            if let Some(child) = rows[i].get("writePaths") {
                if !paths::covered(scope, child) { return Err(Invalid); }
            } else {
                rows[i]["writePaths"] = scope.clone();
            }
        }
        // Keep external prerequisites, never feed the parent's own descendants back into a child.
        for dep in edges[p].clone() {
            if !parents[dep].contains(&p) && !edges[i].contains(&dep) { edges[i].push(dep); }
        }
        rows[i]["prerequisites"] = V::Array(edges[i].iter().map(|&d| rows[d]["id"].clone()).collect());
    }
    Ok(())
}
