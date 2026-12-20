#!/usr/bin/env node
// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// Brand marks for Vapor products: logos that name a third-party tool or site.
//
//   node scripts/marks.mjs sync [id ...]   fetch the pinned sources and rewrite marks/
//   node scripts/marks.mjs check           verify marks/ offline (CI runs this)
//   node scripts/marks.mjs find <term>     list candidate files for a new brand
//
// marks/sources.json is the only hand-edited file. Each brand names one source.
// sync writes marks/files/<id>.<svg|png>, marks/index.json, and marks/LICENSES.txt.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const marksDir = join(root, "marks");
const filesDir = join(marksDir, "files");
const sourcesPath = join(marksDir, "sources.json");
const indexPath = join(marksDir, "index.json");
const licensesPath = join(marksDir, "LICENSES.txt");

// Lower index wins in `find`. Brands in sources.json may name any set.
const PREFERENCE = ["lobe", "logos", "svgl", "simple-icons", "devicon", "github", "favicon"];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^[0-9a-f]{40}$/;
const NOTICE = "These marks name third-party tools and sites in Vapor products. Their owners keep all rights to their trademarks. Use does not imply affiliation or endorsement. Use a mark only beside the name of the product it identifies.";

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function readSources(text = readFileSync(sourcesPath, "utf8")) {
  const sources = JSON.parse(text);
  const problems = [];
  for (const [key, set] of Object.entries(sources.sets)) {
    if (set.kind === "npm" && !/^\d+\.\d+\.\d+$/.test(set.version)) problems.push(`${key}: pin an exact npm version`);
    if (set.kind === "github" && !HEX.test(set.commit)) problems.push(`${key}: pin a full commit`);
    const licenseUrl = set.licenseUrl && /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[0-9a-f]{40}\/(.+)$/.exec(set.licenseUrl);
    if (set.licenseUrl && (!licenseUrl || !safePath(licenseUrl[1]))) problems.push(`${key}: pin licenseUrl to a file at a commit`);
    if (set.kind !== "favicon" && !set.licenseFile && !set.licenseUrl) problems.push(`${key}: name a licenseFile or licenseUrl`);
  }
  for (const [key, set] of Object.entries(sources.sets)) {
    if (set.licenseFile && !safePath(set.licenseFile)) problems.push(`${key}: licenseFile must be a relative path inside the source`);
  }
  for (const [id, brand] of Object.entries(sources.brands)) {
    if (!ID.test(id)) problems.push(`${id}: use lowercase words joined by hyphens`);
    if (!brand.name || !Array.isArray(brand.domains) || brand.domains.length === 0) problems.push(`${id}: needs a name and at least one domain`);
    const source = brand.source;
    if (!source || typeof source !== "object") { problems.push(`${id}: needs a source`); continue; }
    for (const field of ["path", "licenseFile"]) {
      if (source[field] !== undefined && !safePath(source[field])) problems.push(`${id}: ${field} must be a relative path inside the source`);
    }
    if (source.fill !== undefined && source.fill !== "brand") problems.push(`${id}: fill must be "brand"`);
    if (source.set === "github") {
      if (!/^[\w.-]+\/[\w.-]+$/.test(source.repo) || !HEX.test(source.commit) || !source.path || !source.licenseFile) {
        problems.push(`${id}: a github source needs repo, a full commit, path, and licenseFile`);
      }
    } else if (source.set === "favicon") {
      if (!brand.domains.includes(source.domain)) problems.push(`${id}: the favicon domain must be one of the brand's domains`);
    } else if (!sources.sets[source.set] || !source.path) {
      problems.push(`${id}: unknown set ${source.set} or missing path`);
    }
    if (source.fill && source.set !== "simple-icons") problems.push(`${id}: only Simple Icons marks take a fill`);
  }
  return { sources, problems };
}

// A source path stays inside its package or pinned commit: no parent segments, escapes, or absolute paths.
export const safePath = (path) => typeof path === "string" && path.length > 0 &&
  !path.startsWith("/") && !/[\\%?#]/.test(path) && path.split("/").every((part) => part && part !== "." && part !== "..");

const sortKeys = (value) => Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));

// What a mark was built from: its source entry and the pinned version or commit of its set.
// check compares this with sources.json so an edited pin without a sync fails.
export function pinOf(sources, source) {
  const set = sources.sets[source.set] ?? {};
  const from = source.set === "github" ? {kind: "github", repo: source.repo} : {kind: set.kind ?? null, package: set.package ?? null, repo: set.repo ?? null};
  // The set hash covers its name, license, URL, and note, which LICENSES.txt headers repeat.
  return sortKeys({...source, ...from, pin: source.commit ?? set.version ?? set.commit ?? null,
    license: set.licenseUrl ?? set.licenseFile ?? source.licenseFile ?? null, setHash: sha256(JSON.stringify(sortKeys(set))).slice(0, 16)});
}

function fileName(id, source) {
  const ext = source.set === "favicon" ? ".png" : extname(source.path).toLowerCase();
  if (![".svg", ".png"].includes(ext)) throw new Error(`${id}: marks must be SVG or PNG`);
  return id + ext;
}

// Relative luminance from WCAG 2.2, for a six-digit sRGB hex color.
export function luminance(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Products show marks on a light tile (#f4f4f2). WCAG exempts logos from contrast minimums, so keep
// a brand color unless it nearly vanishes there (under 1.5:1, such as Gerrit's #EEEEEE).
const TILE = "f4f4f2";
export const readableOnTile = (hex) => (luminance(TILE) + 0.05) / (luminance(hex) + 0.05) >= 1.5;

// Simple Icons paths have no fill. Paint them in the brand color from the package data,
// or leave them black when that color would wash out on the tile.
export function paint(svg, hex) {
  if (!/^[0-9A-Fa-f]{6}$/.test(hex)) throw new Error("Simple Icons color must be six hex digits");
  if (/[\s/]fill\s*=/.test(svg)) throw new Error("Simple Icons mark already has a fill");
  if (!/<svg\b/.test(svg)) throw new Error("Simple Icons mark has no <svg> element");
  return readableOnTile(hex) ? svg.replace(/<svg\b/, `<svg fill="#${hex}"`) : svg;
}

// An SVG mark must be a standalone image. Accept only the elements and attributes that static
// logos use, so script, styles, animation, foreign content, and external loads cannot pass.
const ELEMENTS = new Set(["svg", "g", "path", "circle", "rect", "ellipse", "line", "polygon", "polyline", "defs",
  "linearGradient", "radialGradient", "stop", "clipPath", "mask", "use", "title", "desc", "symbol", "filter",
  "feGaussianBlur", "feFlood", "feBlend", "feOffset", "feColorMatrix", "feComposite", "feMerge", "feMergeNode"]);
const ATTRIBUTES = new Set(["xmlns", "xmlns:xlink", "xml:space", "version", "id", "class", "role", "viewBox", "width",
  "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "d", "points", "transform",
  "preserveAspectRatio", "fill", "fill-rule", "fill-opacity", "clip-rule", "clip-path", "clipPathUnits", "mask",
  "maskUnits", "maskContentUnits", "opacity", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "stroke-miterlimit", "stroke-dasharray", "stroke-opacity", "paint-order", "style", "offset", "stop-color",
  "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "href", "xlink:href", "filter",
  "filterUnits", "primitiveUnits", "color-interpolation-filters", "stdDeviation", "in", "in2", "result",
  "flood-color", "flood-opacity", "mode", "dx", "dy", "type", "values", "operator", "k1", "k2", "k3", "k4",
  "alignment-baseline", "display", "visibility", "shape-rendering", "aria-hidden", "focusable"]);
const LOCAL_URL = /url\(\s*["']?#[^\s"'()\\<>]+["']?\s*\)/gi;
const NAMESPACES = new Set(["http://www.w3.org/2000/svg", "http://www.w3.org/1999/xlink"]);

export function unsafeSvg(text) {
  // Comments are refused too: XML and HTML parsers end them in different places.
  const body = text.replace(/^\uFEFF/, "").replace(/^\s*<\?xml\s[^?<>]*\?>/, "");
  if (/<!|<\?/.test(body)) return "contains a comment, declaration, CDATA, or processing instruction";
  const tag = /<(\/?)([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let first = null;
  for (const [, closing, name, rest] of body.matchAll(tag)) {
    if (!ELEMENTS.has(name)) return `contains <${name}>`;
    first ??= name;
    if (closing) { if (rest.trim()) return `malformed </${name}>`; continue; }
    const attribute = /\s+([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let leftover = rest;
    for (const [whole, key, double, single] of rest.matchAll(attribute)) {
      leftover = leftover.replace(whole, "");
      const value = double ?? single;
      // Entities would hide characters from these checks once an HTML parser decodes them.
      if (value.includes("&")) return `has an entity in ${key}`;
      if (value.includes("/*")) return `has a comment in ${key}`;
      if (!ATTRIBUTES.has(key)) return `contains attribute ${key}`;
      if (key.startsWith("xmlns") && !NAMESPACES.has(value)) return `declares namespace ${value}`;
      if ((key === "href" || key === "xlink:href") && !/^#[^\s"'()\\<>]+$/.test(value)) return "references an external file";
      // Remove local url(#id) references, then refuse any url( that is left. Both regexes run in linear time.
      if (/url\(/i.test(value.replace(LOCAL_URL, ""))) return "references an external file";
      if (/[\\@<>]|javascript:|expression\(/i.test(value)) return `has an unsafe ${key} value`;
      if (key === "style") {
        // CSS may name colors and layout only: no strings, and no functions but local url(#id) and colors.
        const css = value.replace(LOCAL_URL, "");
        if (/["']/.test(css)) return "has a string in style";
        const fn = [...css.matchAll(/([a-z-]+)\s*\(/gi)].map((m) => m[1].toLowerCase()).find((f) => !["rgb", "rgba", "hsl", "hsla", "var"].includes(f));
        if (fn) return `uses ${fn}() in style`;
      }
    }
    if (leftover.replace(/\s*\/?\s*$/, "").trim()) return `has an unquoted or malformed attribute on <${name}>`;
  }
  if (first !== "svg" || !/^\s*<svg[\s>]/.test(body)) return "does not start with <svg>";
  if (body.replace(tag, "").includes("<")) return "contains a malformed tag";
  return null;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function fetchBytes(url) {
  const response = await fetch(url, { headers: { "user-agent": "vapor-ui-marks" }, redirect: "follow" });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// Download each pinned npm package once per run and unpack it.
async function npmPackage(cache, set) {
  const dir = join(cache, set.package.replace(/[@/]/g, "_") + "-" + set.version);
  if (existsSync(dir)) return dir;
  const meta = JSON.parse((await fetchBytes(`https://registry.npmjs.org/${set.package}/${set.version}`)).toString("utf8"));
  const tarball = await fetchBytes(meta.dist.tarball);
  const [algorithm, digest] = meta.dist.integrity.split("-");
  if (createHash(algorithm).update(tarball).digest("base64") !== digest) throw new Error(`${set.package}: integrity mismatch`);
  mkdirSync(dir, { recursive: true });
  const archive = join(cache, "package.tgz");
  writeFileSync(archive, tarball);
  execFileSync("tar", ["-xzf", archive, "-C", dir, "--strip-components=1"]);
  rmSync(archive);
  return dir;
}

async function readFromSet(cache, sets, set, path) {
  const spec = sets[set];
  if (spec.kind === "npm") return readFileSync(join(await npmPackage(cache, spec), path));
  if (spec.kind === "github") return fetchBytes(`https://raw.githubusercontent.com/${spec.repo}/${spec.commit}/${path}`);
  throw new Error(`${set}: cannot read files`);
}

async function simpleIconHex(cache, sets, path) {
  const data = JSON.parse((await readFromSet(cache, sets, "simple-icons", "data/simple-icons.json")).toString("utf8"));
  const slug = path.replace(/^icons\//, "").replace(/\.svg$/, "");
  const titleToSlug = (title) => title.toLowerCase().replace(/\+/g, "plus").replace(/\./g, "dot").replace(/&/g, "and")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const entry = data.find((icon) => (icon.slug ?? titleToSlug(icon.title)) === slug);
  if (!entry) throw new Error(`simple-icons: no data for ${slug}`);
  return entry.hex;
}

async function resolve(cache, sources, id) {
  const brand = sources.brands[id];
  const source = brand.source;
  let bytes;
  let origin;
  if (source.set === "github") {
    bytes = await fetchBytes(`https://raw.githubusercontent.com/${source.repo}/${source.commit}/${source.path}`);
    origin = `https://github.com/${source.repo}/blob/${source.commit}/${source.path}`;
  } else if (source.set === "favicon") {
    bytes = await fetchBytes(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(source.domain)}&sz=128`);
    origin = `https://www.google.com/s2/favicons?domain=${source.domain}&sz=128`;
  } else {
    bytes = await readFromSet(cache, sources.sets, source.set, source.path);
    origin = source.path;
    if (source.fill === "brand") bytes = Buffer.from(paint(bytes.toString("utf8"), await simpleIconHex(cache, sources.sets, source.path)));
  }
  const file = fileName(id, source);
  if (file.endsWith(".svg")) {
    const problem = unsafeSvg(bytes.toString("utf8"));
    if (problem) throw new Error(`${id}: ${problem}`);
  } else if (!bytes.subarray(0, 8).equals(PNG)) {
    throw new Error(`${id}: expected a PNG`);
  }
  return { file, bytes, origin };
}

async function licenseText(cache, sources, set, brandSource) {
  if (set === "favicon") return null;
  if (set === "github") {
    return (await fetchBytes(`https://raw.githubusercontent.com/${brandSource.repo}/${brandSource.commit}/${brandSource.licenseFile}`)).toString("utf8");
  }
  // Some npm packages ship without their license file. licenseUrl pins it at a commit instead.
  if (sources.sets[set].licenseUrl) return (await fetchBytes(sources.sets[set].licenseUrl)).toString("utf8");
  return (await readFromSet(cache, sources.sets, set, sources.sets[set].licenseFile)).toString("utf8");
}

function setTitle(sources, set, brandSource) {
  if (set === "github") return `${brandSource.repo} at ${brandSource.commit.slice(0, 12)}\nhttps://github.com/${brandSource.repo}`;
  const spec = sources.sets[set];
  const version = spec.version ?? (spec.commit ? spec.commit.slice(0, 12) : "");
  return [`${spec.name}${version ? " " + version : ""} (${spec.license})`, spec.url, spec.note].filter(Boolean).join("\n");
}

async function sync(only) {
  const { sources, problems } = readSources();
  if (problems.length) throw new Error(problems.join("\n"));
  const previous = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : { marks: {} };
  const ids = Object.keys(sources.brands).sort();
  for (const id of only) if (!sources.brands[id]) throw new Error(`${id}: not in sources.json`);
  const cache = mkdtempSync(join(tmpdir(), "vapor-marks-"));
  try {
    mkdirSync(filesDir, { recursive: true });
    const marks = {};
    for (const id of ids) {
      const brand = sources.brands[id];
      if (only.length && !only.includes(id) && previous.marks[id]) {
        marks[id] = previous.marks[id];
        continue;
      }
      const { file, bytes, origin } = await resolve(cache, sources, id);
      for (const old of readdirSync(filesDir)) if (old.startsWith(id + ".") && old !== file) rmSync(join(filesDir, old));
      writeFileSync(join(filesDir, file), bytes);
      marks[id] = { name: brand.name, domains: brand.domains, file: "files/" + file, set: brand.source.set, source: pinOf(sources, brand.source), origin, sha256: sha256(bytes) };
      console.log(`${id}\t${brand.source.set}\t${file}`);
    }
    for (const file of readdirSync(filesDir)) {
      if (!Object.values(marks).some((mark) => mark.file === "files/" + file)) rmSync(join(filesDir, file));
    }

    // Group attributions by source, then append each source's license once.
    const groups = new Map();
    for (const id of ids) {
      const source = sources.brands[id].source;
      const key = source.set === "github" ? `github:${source.repo}@${source.commit}` : source.set;
      if (!groups.has(key)) groups.set(key, { set: source.set, source, ids: [] });
      groups.get(key).ids.push(id);
    }
    const parts = [NOTICE, ""];
    for (const key of [...groups.keys()].sort((a, b) => PREFERENCE.indexOf(a.split(":")[0]) - PREFERENCE.indexOf(b.split(":")[0]) || a.localeCompare(b))) {
      const { set, source, ids: members } = groups.get(key);
      parts.push("-".repeat(72), setTitle(sources, set, source), "");
      for (const id of members) parts.push(`${marks[id].file.replace("files/", "")} from ${marks[id].origin}`);
      const text = await licenseText(cache, sources, set, source);
      parts.push("", text ? text.trim() : sources.sets.favicon.note, "");
    }
    const licensesText = parts.join("\n");
    writeFileSync(licensesPath, licensesText);
    writeFileSync(indexPath, JSON.stringify({ notice: NOTICE, licenses: sha256(licensesText), marks }, null, 2) + "\n");
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

export function checkMarks(dir = marksDir) {
  const problems = [];
  const { sources, problems: sourceProblems } = readSources(readFileSync(join(dir, "sources.json"), "utf8"));
  problems.push(...sourceProblems);
  const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
  const licenses = readFileSync(join(dir, "LICENSES.txt"), "utf8");
  if (index.licenses !== sha256(licenses)) problems.push("LICENSES.txt changed since sync");
  const expected = Object.keys(sources.brands).sort();
  const actual = Object.keys(index.marks).sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) problems.push("index.json and sources.json list different brands: run sync");
  for (const [id, mark] of Object.entries(index.marks)) {
    const brand = sources.brands[id];
    if (!brand) continue;
    if (mark.set !== brand.source.set || mark.name !== brand.name || JSON.stringify(mark.domains) !== JSON.stringify(brand.domains) ||
        JSON.stringify(sortKeys(mark.source ?? {})) !== JSON.stringify(pinOf(sources, brand.source))) {
      problems.push(`${id}: index.json is older than sources.json: run sync ${id}`);
    }
    const path = join(dir, mark.file);
    if (!existsSync(path)) { problems.push(`${id}: missing ${mark.file}`); continue; }
    const bytes = readFileSync(path);
    if (sha256(bytes) !== mark.sha256) problems.push(`${id}: ${mark.file} changed since sync`);
    if (mark.file.endsWith(".svg")) {
      const problem = unsafeSvg(bytes.toString("utf8"));
      if (problem) problems.push(`${id}: ${problem}`);
    }
    if (!licenses.includes(`\n${mark.file.replace("files/", "")} from ${mark.origin}\n`)) problems.push(`${id}: missing from LICENSES.txt`);
    if (mark.source?.pin && !licenses.includes(mark.source.pin.slice(0, 12))) problems.push(`${id}: LICENSES.txt does not name ${mark.source.pin}`);
  }
  for (const file of readdirSync(join(dir, "files"))) {
    if (!Object.values(index.marks).some((mark) => mark.file === "files/" + file)) problems.push(`files/${file}: not in index.json`);
  }
  return problems;
}

async function find(term) {
  const { sources } = readSources();
  const needle = term.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  // Try each label but the top-level domain and generic hosts: search.google.com tries search and google.
  const labels = needle.split(".");
  const stems = (labels.length > 1 ? labels.slice(0, -1) : labels)
    .map((label) => label.replace(/[^a-z0-9]/g, ""))
    .filter((label) => label.length > 1 && !["www", "web", "app", "m", "co", "com"].includes(label));
  const cache = mkdtempSync(join(tmpdir(), "vapor-marks-"));
  try {
    const listings = {
      lobe: async () => readdirSync(join(await npmPackage(cache, sources.sets.lobe), "icons")).map((f) => "icons/" + f),
      "simple-icons": async () => readdirSync(join(await npmPackage(cache, sources.sets["simple-icons"]), "icons")).map((f) => "icons/" + f),
      devicon: async () => {
        const icons = join(await npmPackage(cache, sources.sets.devicon), "icons");
        return readdirSync(icons).flatMap((d) => readdirSync(join(icons, d)).map((f) => `icons/${d}/${f}`));
      },
      logos: async () => githubTree(sources.sets.logos, "logos/"),
      svgl: async () => githubTree(sources.sets.svgl, "static/library/"),
    };
    for (const set of PREFERENCE) {
      if (!listings[set]) continue;
      const base = (f) => f.split("/").at(-1).toLowerCase().replace(/[^a-z0-9]/g, "");
      const files = (await listings[set]()).filter((f) => f.endsWith(".svg") && stems.some((stem) => base(f).includes(stem)));
      for (const file of files.slice(0, 12)) console.log(`${set}\t${file}`);
    }
    console.log(`favicon\thttps://www.google.com/s2/favicons?domain=${needle}&sz=128`);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

async function githubTree(set, prefix) {
  const tree = JSON.parse((await fetchBytes(`https://api.github.com/repos/${set.repo}/git/trees/${set.commit}?recursive=1`)).toString("utf8"));
  if (tree.truncated) console.warn(`${set.repo}: GitHub truncated the file list, so some files are missing`);
  return tree.tree.map((entry) => entry.path).filter((path) => path.startsWith(prefix));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  try {
    if (command === "sync") await sync(args);
    else if (command === "check") {
      const problems = checkMarks();
      if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
      console.log(`marks OK (${Object.keys(JSON.parse(readFileSync(indexPath, "utf8")).marks).length} brands)`);
    } else if (command === "find" && args.length === 1) await find(args[0]);
    else { console.error("usage: node scripts/marks.mjs sync [id ...] | check | find <name-or-domain>"); process.exit(2); }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
