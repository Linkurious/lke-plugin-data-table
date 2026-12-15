const assert = require('node:assert');
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {describe, it, beforeEach, afterEach} = require('node:test');
const {runInNewContext} = require('node:vm');
const {valueToText, createTextElement, getDisplayedText, formatTableCell} = require('../public/js/main.js');

const HTML_PAYLOAD = '<img src=x onerror=alert(1)>';

describe('application startup', function() {
  it('should not start the browser application when imported in Node.js', function() {
    const result = spawnSync(process.execPath, [
      '--unhandled-rejections=strict',
      '-e',
      "require('./public/js/main.js')"
    ], {cwd: require('node:path').resolve(__dirname, '..'), encoding: 'utf8'});

    assert.ifError(result.error);
    assert.strictEqual(result.status, 0, result.stderr);
  });

  it('should start the application when loaded as a browser script', function() {
    const classes = [];
    const requests = [];
    const loader = {classList: {add: value => classes.push(value)}};
    const document = {
      getElementById: id => id === 'loader' ? loader : {},
      querySelector: () => ({addEventListener: () => {}})
    };
    class FakeXMLHttpRequest {
      open(method, url) {
        requests.push({method, url});
      }
      setRequestHeader() {}
      send() {}
    }

    runInNewContext(readFileSync(require.resolve('../public/js/main.js'), 'utf8'), {
      document,
      location: {search: '?queryId=1&sourceKey=example'},
      URLSearchParams,
      XMLHttpRequest: FakeXMLHttpRequest
    });

    assert.deepStrictEqual(classes, ['active']);
    assert.deepStrictEqual(requests, [{method: 'POST', url: 'api/getQuery'}]);
  });
});

/**
 * Minimal DOM stand-in (these tests run in Node.js): any attempt to insert a value as HTML throws.
 */
function createFakeElement(tagName) {
  const attributes = {};
  const element = {
    tagName: tagName.toUpperCase(),
    textContent: '',
    attributes,
    setAttribute: function(name, value) {
      attributes[name] = value;
    }
  };
  ['innerHTML', 'outerHTML'].forEach((property) => {
    Object.defineProperty(element, property, {
      set: function() {
        throw new Error(`${property} must not be used to display graph values`);
      }
    });
  });
  return element;
}

function createFakeCell(value) {
  const element = createFakeElement('div');
  return {getValue: () => value, getElement: () => element, element};
}

describe('displaying graph values as text (LKE-15644)', function() {
  let previousDocument;

  beforeEach(function() {
    previousDocument = globalThis.document;
    globalThis.document = {createElement: createFakeElement};
  });

  afterEach(function() {
    globalThis.document = previousDocument;
  });

  describe('valueToText', function() {
    it('should keep strings as they are', function() {
      assert.strictEqual(valueToText(HTML_PAYLOAD), HTML_PAYLOAD);
    });

    it('should convert numbers, booleans and arrays to text', function() {
      assert.strictEqual(valueToText(12.5), '12.5');
      assert.strictEqual(valueToText(false), 'false');
      assert.strictEqual(valueToText(['a', 'b']), 'a,b');
    });

    it('should display null and undefined as an empty text', function() {
      assert.strictEqual(valueToText(null), '');
      assert.strictEqual(valueToText(undefined), '');
    });
  });

  describe('getDisplayedText', function() {
    it('should truncate long values by default', function() {
      assert.strictEqual(getDisplayedText('a'.repeat(50), false), `${'a'.repeat(36)}...`);
    });

    it('should not truncate short values', function() {
      assert.strictEqual(getDisplayedText('a'.repeat(38), false), 'a'.repeat(38));
    });

    it('should not truncate when long values must be shown', function() {
      assert.strictEqual(getDisplayedText('a'.repeat(50), true), 'a'.repeat(50));
    });

    it('should not escape or alter HTML special characters', function() {
      assert.strictEqual(getDisplayedText('Tom & "Jerry" <3', true), 'Tom & "Jerry" <3');
    });
  });

  describe('createTextElement', function() {
    it('should set the text with textContent', function() {
      const element = createTextElement(HTML_PAYLOAD);
      assert.strictEqual(element.tagName, 'SPAN');
      assert.strictEqual(element.textContent, HTML_PAYLOAD);
    });
  });

  describe('formatTableCell (cell formatter and titleFormatter)', function() {
    it('should return a DOM element, not a string that Tabulator would insert with innerHTML', function() {
      const result = formatTableCell(createFakeCell(HTML_PAYLOAD));
      assert.strictEqual(typeof result, 'object');
      assert.strictEqual(result.tagName, 'SPAN');
    });

    it('should display an HTML payload as text', function() {
      const result = formatTableCell(createFakeCell(HTML_PAYLOAD));
      assert.strictEqual(result.textContent, HTML_PAYLOAD);
    });

    it('should display a truncated HTML payload as text', function() {
      const value = `${HTML_PAYLOAD}${'x'.repeat(80)}`;
      const result = formatTableCell(createFakeCell(value));
      assert.strictEqual(result.textContent, `${value.slice(0, 36)}...`);
    });

    it('should display numbers, null and undefined', function() {
      assert.strictEqual(formatTableCell(createFakeCell(42)).textContent, '42');
      assert.strictEqual(formatTableCell(createFakeCell(null)).textContent, '');
      assert.strictEqual(formatTableCell(createFakeCell(undefined)).textContent, '');
    });

    it('should still support right to left text', function() {
      const cell = createFakeCell('abc');
      formatTableCell(cell);
      assert.strictEqual(cell.element.attributes.dir, 'auto');
    });
  });
});

describe('addSingleQuoteToCsvIfNeeded', function() {
  it('should add a single quote in front of a formula', function() {
    assert.strictEqual(
      globalThis.addSingleQuoteToCsvIfNeeded('=SUM(A1:A2)'),
      `'=SUM(A1:A2)`
    )
  });

  it('should not add a quote in front of a string', function() {
    assert.strictEqual(
      globalThis.addSingleQuoteToCsvIfNeeded('abc'),
      `abc`
    )
  });

  it('should not add a quote in front of a positive number', function() {
    assert.strictEqual(
      globalThis.addSingleQuoteToCsvIfNeeded('12.5'),
      `12.5`
    )
  });

  it('should add a quote in front of a negative number', function() {
    assert.strictEqual(
      globalThis.addSingleQuoteToCsvIfNeeded('-12'),
      `'-12`
    )
  });
});
