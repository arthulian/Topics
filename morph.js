/* Local English word-family matcher for the on-site searches.
   Inflections and common derivations share a key. No network calls. */
var Morph = (function () {
  "use strict";
  var IRREG = {
    ran: "run", running: "run", runs: "run", run: "run",
    went: "go", gone: "go", goes: "go", going: "go", go: "go",
    people: "person", persons: "person", person: "person",
    men: "man", man: "man", women: "woman", woman: "woman",
    children: "child", child: "child",
    indices: "index", indexes: "index", index: "index",
    was: "be", were: "be", been: "be", being: "be", am: "be", is: "be", are: "be", be: "be"
  };
  /* Stems that must not merge unrelated words (university / universe). */
  var BLOCK = { univers: 1 };

  function norm(w) {
    return String(w || "").toLowerCase().replace(/[’']/g, "");
  }

  function undouble(s) {
    return /(.)\1$/.test(s) ? s.slice(0, -1) : s;
  }

  /* Strip one inflection. Returns {stem, restored} where restored adds a dropped -e when safe. */
  function stripInflection(w) {
    var stem = w, restored = "", undoubled = false;
    if (w.length >= 5 && /ies$/.test(w)) stem = w.slice(0, -3) + "y";
    else if (w.length >= 5 && /ied$/.test(w)) stem = w.slice(0, -3) + "y";
    else if (w.length >= 6 && /ing$/.test(w)) {
      stem = w.slice(0, -3);
      if (/(.)\1$/.test(stem)) { stem = undouble(stem); undoubled = true; }
      else if (!/e$/.test(stem) && stem.length >= 3) restored = stem + "e";
    } else if (w.length >= 5 && /ed$/.test(w)) {
      stem = w.slice(0, -2);
      if (/(.)\1$/.test(stem)) { stem = undouble(stem); undoubled = true; }
      else if (!/e$/.test(stem) && stem.length >= 3) restored = stem + "e";
    } else if (w.length >= 4 && /es$/.test(w)) {
      /* boxes/matches take -es; assumes/virtues are stem + s. */
      if (/(?:ss|sh|ch|x|z|o)es$/.test(w)) stem = w.slice(0, -2);
      else stem = w.slice(0, -1);
    } else if (w.length >= 4 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) stem = w.slice(0, -1);
    else if (w.length >= 6 && /iest$/.test(w)) stem = w.slice(0, -4) + "y";
    else if (w.length >= 5 && /ier$/.test(w)) stem = w.slice(0, -3) + "y";
    else if (w.length >= 6 && /est$/.test(w)) {
      stem = w.slice(0, -3);
      if (/(.)\1$/.test(stem)) stem = undouble(stem);
    } else if (w.length >= 5 && /er$/.test(w) && !/(ee|i)er$/.test(w)) {
      stem = w.slice(0, -2);
      if (/(.)\1$/.test(stem)) stem = undouble(stem);
    }
    if (undoubled) restored = "";
    if (stem === w) restored = "";
    return { stem: stem, restored: restored };
  }

  /* One derivational peel. eRestore is an extra key (virtu + e = virtue), not a bare short stem. */
  var DERIV = [
    ["ification", false, 3],
    ["ization", false, 4],
    ["isation", false, 4],
    ["ously", true, 4],
    ["ively", true, 3],
    ["ption", true, 4],
    ["ation", true, 4],
    ["ition", false, 4],
    ["otion", false, 4],
    ["ution", false, 4],
    ["sion", true, 4],
    ["ion", true, 4],
    ["ness", false, 4],
    ["ment", false, 4],
    ["ous", true, 4],
    ["ive", true, 3],
    ["ify", false, 3],
    ["ize", false, 4],
    ["ise", false, 4],
    ["ity", false, 5],
    ["ance", false, 4],
    ["ence", false, 4],
    ["ily", false, 4],
    ["ly", false, 4],
    ["ice", false, 4],
    ["ful", false, 4],
    ["less", false, 4],
    ["ism", false, 4],
    ["ist", false, 4]
  ];

  function peel(w) {
    var out = [];
    var i, suf, stem, min, restore;
    for (i = 0; i < DERIV.length; i++) {
      suf = DERIV[i][0];
      restore = DERIV[i][1];
      min = DERIV[i][2];
      if (w.slice(-suf.length) !== suf) continue;
      if (suf === "ly" && /[aeiou]ly$/.test(w)) continue;
      if (suf === "ily") {
        /* happily → happy; family does not end in a doubled consonant + ily. */
        var body = w.slice(0, -3);
        if (!/(.)\1$/.test(body)) continue;
        stem = body + "y";
        if (stem.length >= min) out.push(stem);
        continue;
      }
      stem = w.slice(0, -suf.length);
      if (stem.length < min) continue;
      if (BLOCK[stem]) continue;
      out.push(stem);
      if (restore && !/e$/.test(stem)) {
        /* decide/decision: -de verbs surface as -sion. */
        var withE = (suf === "sion" && /[aeiou]$/.test(stem)) ? stem + "de" : stem + "e";
        if (!BLOCK[withE]) out.push(withE);
      }
      break;
    }
    return out;
  }

  function familyKeys(raw) {
    var w = norm(raw);
    var out = Object.create(null);
    function add(k) {
      if (typeof k !== "string" || k.length < 3 || BLOCK[k]) return;
      out[k] = 1;
    }
    if (!w || w.length < 2) return [];
    add(w);
    if (IRREG[w]) add(IRREG[w]);
    var base = IRREG[w] || w;
    var inf = stripInflection(base);
    add(inf.stem);
    if (inf.restored) add(inf.restored);
    var seeds = [base, inf.stem];
    if (inf.restored) seeds.push(inf.restored);
    var seen = Object.create(null), queue = [], qi;
    for (qi = 0; qi < seeds.length; qi++) if (typeof seeds[qi] === "string" && !seen[seeds[qi]]) { seen[seeds[qi]] = 1; queue.push(seeds[qi]); }
    var guard = 0;
    while (queue.length && guard < 12) {
      guard++;
      var cur = queue.shift();
      if (typeof cur !== "string") continue;
      var peeled = peel(cur);
      for (qi = 0; qi < peeled.length; qi++) {
        add(peeled[qi]);
        if (!seen[peeled[qi]]) { seen[peeled[qi]] = 1; queue.push(peeled[qi]); }
      }
    }
    return Object.keys(out);
  }

  /* Keys are cached per surface form. Article search uses this index instead of
     a giant regular expression over the full text on every keystroke. */
  var keyCache = Object.create(null);
  function cachedKeys(raw) {
    var w = norm(raw);
    if (Object.prototype.hasOwnProperty.call(keyCache, w)) return keyCache[w];
    var ks = familyKeys(w);
    keyCache[w] = ks;
    return ks;
  }
  var TOK = /[\p{L}\p{N}]+/gu;
  function analyze(s) {
    s = String(s || "");
    var tokens = [];
    TOK.lastIndex = 0;
    var m;
    while ((m = TOK.exec(s))) {
      var w = norm(m[0]);
      tokens.push({ w: w, start: m.index, end: m.index + m[0].length, keys: cachedKeys(w) });
    }
    return tokens;
  }
  function keyMap(list) {
    var o = Object.create(null), i;
    for (i = 0; i < list.length; i++) o[list[i]] = 1;
    return o;
  }
  function tokenHit(tok, map) {
    var ks = tok.keys, i;
    for (i = 0; i < ks.length; i++) if (map[ks[i]]) return true;
    return false;
  }
  function anyHit(tokens, map) {
    for (var i = 0; i < tokens.length; i++) if (tokenHit(tokens[i], map)) return true;
    return false;
  }
  function countHits(tokens, map) {
    var n = 0, i;
    for (i = 0; i < tokens.length; i++) if (tokenHit(tokens[i], map)) n++;
    return n;
  }
  function phraseParts(q, isStop) {
    var parts = String(q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return null;
    return parts.map(function (w) {
      w = norm(w);
      if (isStop(w)) return { stop: 1, w: w };
      return { stop: 0, map: keyMap(cachedKeys(w)) };
    });
  }
  function hasPhrase(tokens, parts) {
    if (!parts) return -1;
    var n = parts.length, i, j, p, t, k, ks, hit;
    outer: for (i = 0; i + n <= tokens.length; i++) {
      for (j = 0; j < n; j++) {
        p = parts[j]; t = tokens[i + j];
        if (p.stop) { if (t.w !== p.w) continue outer; }
        else {
          ks = t.keys; hit = false;
          for (k = 0; k < ks.length; k++) if (p.map[ks[k]]) { hit = true; break; }
          if (!hit) continue outer;
        }
      }
      return i;
    }
    return -1;
  }
  function prepareArticle(a) {
    if (a._ix) return a._ix;
    var title = analyze(a.title || ""), summary = analyze(a.summary || ""), text = analyze(a.text || "");
    a._ix = { title: title, summary: summary, text: text, all: title.concat(summary, text) };
    return a._ix;
  }
  function prepareConcepts(articles, fields) {
    articles.forEach(function (a) {
      if (!a._titleIx) a._titleIx = analyze(a.title || "");
      fields.forEach(function (f) {
        (a[f] || []).forEach(function (it) {
          if (it._ix) return;
          it._ix = { name: analyze(it.name || ""), note: analyze(it.note || "") };
        });
      });
    });
  }
  /* Index a few records at a time so the first keystroke does not lock the page. */
  function prepareAll(articles, concepts, fields, done) {
    var jobs = [];
    (articles || []).forEach(function (a) { jobs.push(function () { prepareArticle(a); }); });
    (concepts || []).forEach(function (a) { jobs.push(function () { prepareConcepts([a], fields || []); }); });
    var i = 0;
    function step() {
      var t = Date.now();
      while (i < jobs.length && Date.now() - t < 12) jobs[i++]();
      if (i < jobs.length) setTimeout(step, 0);
      else if (done) done();
    }
    setTimeout(step, 0);
  }
  function mapsFor(ws) {
    return ws.map(function (w) { return keyMap(cachedKeys(w)); });
  }
  function textHits(s, maps) {
    if (!maps.length) return false;
    var tokens = analyze(s), i, j;
    for (i = 0; i < tokens.length; i++) for (j = 0; j < maps.length; j++) if (tokenHit(tokens[i], maps[j])) return true;
    return false;
  }
  function hitCount(s, maps) {
    var tokens = analyze(s), n = 0, i, j, hit;
    for (i = 0; i < tokens.length; i++) {
      hit = false;
      for (j = 0; j < maps.length && !hit; j++) if (tokenHit(tokens[i], maps[j])) hit = true;
      if (hit) n++;
    }
    return n;
  }
  function mark(s, maps, parts, esc, cls) {
    var tokens = analyze(s);
    var ranges = [], i, j, n, end, hit;
    if (parts) {
      n = parts.length;
      outer: for (i = 0; i + n <= tokens.length; i++) {
        for (j = 0; j < n; j++) {
          var p = parts[j], t = tokens[i + j];
          if (p.stop) { if (t.w !== p.w) continue outer; }
          else if (!tokenHit(t, p.map)) continue outer;
        }
        ranges.push([tokens[i].start, tokens[i + n - 1].end]);
        i += n - 1;
      }
    }
    for (i = 0; i < tokens.length; i++) {
      end = tokens[i].end;
      hit = false;
      for (j = 0; j < ranges.length; j++) if (tokens[i].start >= ranges[j][0] && end <= ranges[j][1]) { hit = true; break; }
      if (hit) continue;
      for (j = 0; j < maps.length; j++) if (tokenHit(tokens[i], maps[j])) { ranges.push([tokens[i].start, end]); break; }
    }
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var out = "", last = 0, open = cls ? '<mark class="' + cls + '">' : "<mark>";
    for (i = 0; i < ranges.length; i++) {
      if (ranges[i][0] < last) continue;
      out += esc(s.slice(last, ranges[i][0])) + open + esc(s.slice(ranges[i][0], ranges[i][1])) + "</mark>";
      last = ranges[i][1];
    }
    return out + esc(s.slice(last));
  }
  function keyBag(tokens) {
    var o = Object.create(null), i, j, ks;
    for (i = 0; i < tokens.length; i++) {
      ks = tokens[i].keys;
      for (j = 0; j < ks.length; j++) o[ks[j]] = 1;
    }
    return o;
  }

  return {
    keys: cachedKeys, norm: norm,
    analyze: analyze, phraseParts: phraseParts, hasPhrase: hasPhrase,
    prepareArticle: prepareArticle, prepareConcepts: prepareConcepts, prepareAll: prepareAll,
    mapsFor: mapsFor, anyHit: anyHit, countHits: countHits, textHits: textHits,
    hitCount: hitCount, mark: mark, keyBag: keyBag, tokenHit: tokenHit
  };
})();
if (typeof module !== "undefined") module.exports = Morph;
