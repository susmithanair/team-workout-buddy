#!/usr/bin/env node

import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const requiredDocuments = ["spec.md", "plan.md", "verification.md"];
const allowedStatuses = new Set(["draft", "ready", "in-progress", "done"]);
const allowedSourceKinds = new Set(["slack", "issue", "email", "meeting", "manual"]);
const timeoutMs = 10_000;

function usage() {
  console.error(
    "Usage: node scripts/validate-specs.mjs <spec-folder> [--document spec.md|plan.md|verification.md] [--offline]",
  );
  process.exit(2);
}

function parseArgs(args) {
  const options = { folder: null, document: null, offline: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--offline") {
      options.offline = true;
    } else if (arg === "--document") {
      options.document = args[index + 1];
      if (!options.document) usage();
      index += 1;
    } else if (arg.startsWith("-") || options.folder) {
      usage();
    } else {
      options.folder = arg;
    }
  }
  if (!options.folder || (options.document && !requiredDocuments.includes(options.document))) {
    usage();
  }
  return options;
}

function parseFrontMatter(markdown, filePath, errors) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    errors.push(`${filePath}: missing YAML front matter`);
    return null;
  }

  const values = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([a-z_]+):\s*(.*?)\s*$/);
    if (!field) {
      errors.push(`${filePath}: invalid front matter line: ${line}`);
      continue;
    }
    values[field[1]] = field[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

function validateSections(markdown, kind, filePath, errors) {
  const sections = {
    spec: ["Summary", "Context", "Goals and non-goals", "Business acceptance criteria"],
    plan: ["Repository fit", "Design and data flow", "Implementation slices", "Technical acceptance criteria"],
    verification: ["Automated coverage", "Commands and environment", "Evidence"],
  };
  for (const heading of sections[kind]) {
    if (!new RegExp(`^## ${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m").test(markdown)) {
      errors.push(`${filePath}: missing required section "## ${heading}"`);
    }
  }
}

function markdownLinks(markdown) {
  const links = [];
  const linkPattern = /!?\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+[^)]*)?\)/g;
  for (const match of markdown.matchAll(linkPattern)) {
    const target = match[1].startsWith("<") && match[1].endsWith(">")
      ? match[1].slice(1, -1)
      : match[1];
    links.push(target.replace(/\\([()\\])/g, "$1"));
  }
  return links;
}

function headingIds(markdown) {
  const ids = new Set();
  for (const match of markdown.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const title = match[1]
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-");
    ids.add(title);
  }
  return ids;
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

async function checkRemoteLink(url, cache, filePath, errors) {
  const key = `${url.origin}${url.pathname}${url.search}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      for (const method of ["HEAD", "GET"]) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(key, {
            method,
            redirect: "follow",
            signal: controller.signal,
            headers: method === "GET" ? { Range: "bytes=0-0" } : undefined,
          });
          if (method === "GET") await response.body?.cancel();
          if (response.ok || (response.status >= 300 && response.status < 400)) return null;
          if (method === "HEAD" && [403, 405, 501].includes(response.status)) continue;
          return `HTTP ${response.status}`;
        } catch (error) {
          if (method === "HEAD") continue;
          return error.name === "AbortError" ? `timed out after ${timeoutMs}ms` : error.message;
        } finally {
          clearTimeout(timeout);
        }
      }
      return "could not check remote URL";
    })());
  }
  const problem = await cache.get(key);
  if (problem) errors.push(`${filePath}: remote link ${url.href} failed (${problem})`);
}

async function validateLinks(markdown, filePath, offline, remoteCache, errors) {
  for (const target of markdownLinks(markdown)) {
    let url;
    try {
      url = new URL(target);
    } catch {
      url = null;
    }

    if (url && ["http:", "https:"].includes(url.protocol)) {
      if (url.protocol !== "https:") {
        errors.push(`${filePath}: external links must use HTTPS: ${target}`);
      } else if (!offline) {
        await checkRemoteLink(url, remoteCache, filePath, errors);
      }
      continue;
    }
    if (url && ["mailto:", "tel:"].includes(url.protocol)) continue;
    if (url) {
      errors.push(`${filePath}: unsupported link protocol in ${target}`);
      continue;
    }

    const [pathname, rawFragment = ""] = target.split("#", 2);
    const fragment = decodeURIComponent(rawFragment);
    const resolved = pathname ? path.resolve(path.dirname(filePath), decodeURIComponent(pathname)) : filePath;
    try {
      await access(resolved);
    } catch {
      errors.push(`${filePath}: local link target does not exist: ${target}`);
      continue;
    }

    if (!fragment) continue;
    const targetStat = await stat(resolved);
    if (!targetStat.isFile() || !/\.md$/i.test(resolved)) continue;
    const linkedMarkdown = resolved === filePath ? markdown : await readFile(resolved, "utf8");
    if (!headingIds(linkedMarkdown).has(fragment.toLowerCase())) {
      errors.push(`${filePath}: heading anchor does not exist: ${target}`);
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const folder = path.resolve(options.folder);
  const folderName = path.basename(folder);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(folderName)) {
    console.error(`Feature folder must use a kebab-case name: ${folder}`);
    process.exit(1);
  }

  const selectedDocuments = options.document ? [options.document] : requiredDocuments;
  const errors = [];
  const remoteCache = new Map();
  for (const document of selectedDocuments) {
    const filePath = path.join(folder, document);
    let markdown;
    try {
      markdown = await readFile(filePath, "utf8");
    } catch {
      errors.push(`${filePath}: required document is missing or unreadable`);
      continue;
    }

    const kind = document.slice(0, -3);
    const metadata = parseFrontMatter(markdown, filePath, errors);
    if (metadata) {
      if (metadata.document !== kind) errors.push(`${filePath}: document must be "${kind}" in front matter`);
      if (metadata.feature !== folderName) errors.push(`${filePath}: feature must match folder name "${folderName}"`);
      if (!allowedStatuses.has(metadata.status)) errors.push(`${filePath}: status must be one of ${[...allowedStatuses].join(", ")}`);
      if (!allowedSourceKinds.has(metadata.source_kind)) errors.push(`${filePath}: source_kind must be one of ${[...allowedSourceKinds].join(", ")}`);
      if (!metadata.source_url) {
        errors.push(`${filePath}: source_url is required`);
      } else {
        try {
          const sourceUrl = new URL(metadata.source_url);
          if (sourceUrl.protocol !== "https:") errors.push(`${filePath}: source_url must use HTTPS`);
          else {
            if (metadata.source_kind === "slack" && !sourceUrl.hostname.endsWith(".slack.com")) {
              errors.push(`${filePath}: source_url for a Slack source must use a slack.com host`);
            }
            if (!options.offline) await checkRemoteLink(sourceUrl, remoteCache, filePath, errors);
          }
        } catch {
          errors.push(`${filePath}: source_url must be a valid HTTPS URL`);
        }
      }
      if (!isCalendarDate(metadata.source_captured_at ?? "")) {
        errors.push(`${filePath}: source_captured_at must use YYYY-MM-DD format`);
      }
    }
    validateSections(markdown, kind, filePath, errors);
    await validateLinks(markdown, filePath, options.offline, remoteCache, errors);
  }

  if (errors.length) {
    console.error(`Specification validation failed with ${errors.length} issue(s):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(`Validated ${selectedDocuments.join(", ")} in ${folder}${options.offline ? " (offline)" : ""}`);
}

await main();
