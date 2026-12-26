'use strict';

const scripts = /<script\s+src="\/[^"?#]+\.js(?:\?[^"]*)?"\s*><\/script>/gi;
const styles = /<link\s+rel="stylesheet"\s+href="\/[^"?#]+\.css(?:\?[^"]*)?"\s*>/gi;

// Share only the versioned template. Host, relay and cookie state belong to each request.
module.exports = function uiPage(build) {
  let latest;
  return function prepare(release) {
    if (latest?.revision === release.revision) return latest.ready;
    const page = { revision: release.revision };
    latest = page;
    function forget() {
      if (latest === page) latest = undefined;
    }
    page.ready = render(release, forget).catch(error => {
      forget();
      throw error;
    });
    return page.ready;
  };

  async function render(release, forget) {
    const [js, css] = await Promise.all([build('js', release), build('css', release)]);
    if (!js || !css) forget(); // A missing plugin can become available on the next request.
    let html = release.html;
    function replace(pattern, bundle, tag) {
      if (!bundle || !(html.match(pattern)?.length > 1)) return;
      const hash = bundle.etag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
      let first = tag('?v=' + release.revision + '&h=' + hash);
      html = html.replace(pattern, () => {
        const output = first;
        first = '';
        return output;
      });
    }
    replace(scripts, js, query => '<script src="/hub-bundle.js' + query + '"></script>');
    replace(styles, css, query => '<link rel="stylesheet" href="/hub-bundle.css' + query + '">');
    return html;
  }
};
