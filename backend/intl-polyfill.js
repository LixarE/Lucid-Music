// Polyfill Intl for environments like nodejs-mobile (Android) compiled without ICU/Intl

function initIntlPolyfill() {
  const g = typeof globalThis !== 'undefined' ? globalThis : typeof global !== 'undefined' ? global : this;

  if (!g.Intl) {
    g.Intl = {};
  }

  // 1. DateTimeFormat
  if (!g.Intl.DateTimeFormat) {
    g.Intl.DateTimeFormat = function DateTimeFormat(locales, options = {}) {
      if (!(this instanceof g.Intl.DateTimeFormat)) {
        return new g.Intl.DateTimeFormat(locales, options);
      }
      this.resolvedOptions = function() {
        return {
          locale: 'en-US',
          calendar: 'gregory',
          numberingSystem: 'latn',
          timeZone: 'UTC',
          year: 'numeric',
          month: 'numeric',
          day: 'numeric'
        };
      };
      this.format = function(date) {
        try {
          const d = date instanceof Date ? date : new Date(date || Date.now());
          return d.toISOString();
        } catch (err) {
          console.warn('[IntlPolyfill] Invalid date fallback:', err.message);
          return new Date().toISOString();
        }
      };
      this.formatToParts = function(date) {
        return [{ type: 'literal', value: this.format(date) }];
      };
      this.formatRange = function(startDate, endDate) {
        return `${this.format(startDate)} – ${this.format(endDate)}`;
      };
      this.formatRangeToParts = function(startDate, endDate) {
        return [{ type: 'literal', value: this.formatRange(startDate, endDate) }];
      };
    };
    g.Intl.DateTimeFormat.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 2. NumberFormat
  if (!g.Intl.NumberFormat) {
    g.Intl.NumberFormat = function NumberFormat(locales, options = {}) {
      if (!(this instanceof g.Intl.NumberFormat)) {
        return new g.Intl.NumberFormat(locales, options);
      }
      this.resolvedOptions = function() {
        return {
          locale: 'en-US',
          numberingSystem: 'latn',
          style: options.style || 'decimal',
          minimumIntegerDigits: options.minimumIntegerDigits || 1,
          minimumFractionDigits: options.minimumFractionDigits || 0,
          maximumFractionDigits: options.maximumFractionDigits || 3
        };
      };
      this.format = function(num) {
        const n = Number(num);
        if (isNaN(n)) return 'NaN';
        let str = String(n);
        if (options.minimumIntegerDigits && !str.includes('.')) {
          str = str.padStart(options.minimumIntegerDigits, '0');
        }
        return str;
      };
      this.formatToParts = function(num) {
        return [{ type: 'integer', value: this.format(num) }];
      };
      this.formatRange = function(start, end) {
        return `${this.format(start)} – ${this.format(end)}`;
      };
      this.formatRangeToParts = function(start, end) {
        return [{ type: 'literal', value: this.formatRange(start, end) }];
      };
    };
    g.Intl.NumberFormat.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 3. Collator
  if (!g.Intl.Collator) {
    g.Intl.Collator = function Collator(locales, options = {}) {
      if (!(this instanceof g.Intl.Collator)) {
        return new g.Intl.Collator(locales, options);
      }
      this.compare = function(a, b) {
        return String(a).localeCompare(String(b));
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', usage: 'sort', sensitivity: 'variant' };
      };
    };
    g.Intl.Collator.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 4. PluralRules
  if (!g.Intl.PluralRules) {
    g.Intl.PluralRules = function PluralRules(locales, options = {}) {
      if (!(this instanceof g.Intl.PluralRules)) {
        return new g.Intl.PluralRules(locales, options);
      }
      this.select = function(n) {
        return Number(n) === 1 ? 'one' : 'other';
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', type: 'cardinal' };
      };
    };
    g.Intl.PluralRules.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 5. RelativeTimeFormat
  if (!g.Intl.RelativeTimeFormat) {
    g.Intl.RelativeTimeFormat = function RelativeTimeFormat(locales, options = {}) {
      if (!(this instanceof g.Intl.RelativeTimeFormat)) {
        return new g.Intl.RelativeTimeFormat(locales, options);
      }
      this.format = function(value, unit) {
        return `${value} ${unit}`;
      };
      this.formatToParts = function(value, unit) {
        return [{ type: 'literal', value: this.format(value, unit) }];
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', style: 'long', numeric: 'always' };
      };
    };
    g.Intl.RelativeTimeFormat.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 6. ListFormat
  if (!g.Intl.ListFormat) {
    g.Intl.ListFormat = function ListFormat(locales, options = {}) {
      if (!(this instanceof g.Intl.ListFormat)) {
        return new g.Intl.ListFormat(locales, options);
      }
      this.format = function(list) {
        return Array.isArray(list) ? list.join(', ') : '';
      };
      this.formatToParts = function(list) {
        return [{ type: 'element', value: this.format(list) }];
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', type: 'conjunction', style: 'long' };
      };
    };
    g.Intl.ListFormat.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 7. DisplayNames
  if (!g.Intl.DisplayNames) {
    g.Intl.DisplayNames = function DisplayNames(locales, options = {}) {
      if (!(this instanceof g.Intl.DisplayNames)) {
        return new g.Intl.DisplayNames(locales, options);
      }
      this.of = function(code) {
        return String(code || '');
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', style: 'long', type: options.type || 'language' };
      };
    };
    g.Intl.DisplayNames.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  // 8. Locale
  if (!g.Intl.Locale) {
    g.Intl.Locale = function Locale(tag) {
      if (!(this instanceof g.Intl.Locale)) {
        return new g.Intl.Locale(tag);
      }
      this.baseName = String(tag || 'en-US');
      this.language = this.baseName.split('-')[0] || 'en';
    };
  }

  // 9. Segmenter
  if (!g.Intl.Segmenter) {
    g.Intl.Segmenter = function Segmenter(locales, options = {}) {
      if (!(this instanceof g.Intl.Segmenter)) {
        return new g.Intl.Segmenter(locales, options);
      }
      this.segment = function(input) {
        const text = String(input || '');
        return {
          [Symbol.iterator]: function* () {
            let index = 0;
            for (const char of text) {
              yield { segment: char, index, input: text };
              index += char.length;
            }
          }
        };
      };
      this.resolvedOptions = function() {
        return { locale: 'en-US', granularity: 'grapheme' };
      };
    };
    g.Intl.Segmenter.supportedLocalesOf = function(locales) {
      return Array.isArray(locales) ? locales : [locales].filter(Boolean);
    };
  }

  if (typeof global !== 'undefined') global.Intl = g.Intl;
  if (typeof globalThis !== 'undefined') globalThis.Intl = g.Intl;
}

initIntlPolyfill();
module.exports = initIntlPolyfill;
