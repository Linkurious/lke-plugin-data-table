/*
 * Trusted Types default policy.
 *
 * index.html enforces `require-trusted-types-for 'script'`: assigning a plain string to an HTML sink such as
 * innerHTML throws, unless a default policy converts it. This file must be loaded before Tabulator.
 *
 * The plugin never needs to insert HTML: graph values are displayed as text (see formatTableCell in main.js) and
 * Tabulator only assigns innerHTML to clear an element, to display plain text such as the placeholder, or to display
 * text it already escaped. So the default policy neutralizes every "<": a string that reaches an HTML sink can then
 * only be text and entities, and can never create an element (and never run a script).
 */
(function setupTrustedTypesDefaultPolicy() {
  if (!window.trustedTypes || !window.trustedTypes.createPolicy) {
    return;
  }
  window.trustedTypes.createPolicy('default', {
    createHTML: function createHTML(input) {
      // avoid double escaping entities: only escape "<" and ">", do not escape "&"
      return String(input)
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
    }
  });
})();
