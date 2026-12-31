// Checks of the static site: the account area is only linked (account.tikteam.live), never
// embedded or rebuilt here; every page offers it in the header, the mobile menu and the footer;
// every internal link and anchor resolves. Run: node --test tools/site/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ACCOUNT = { ru: "https://account.tikteam.live/account/", en: "https://account.tikteam.live/en/account/" };
const LABEL = { ru: "Личный кабинет", en: "My account" };
const PAGES = [
  ["index.html", "ru"], ["en/index.html", "en"],
  ["terms/index.html", "ru"], ["refunds/index.html", "ru"], ["privacy/index.html", "ru"],
  ["en/terms/index.html", "en"], ["en/refunds/index.html", "en"], ["en/privacy/index.html", "en"],
];
const read = (page) => readFileSync(join(SITE, page), "utf8").replace(/\r\n/g, "\n");
const hrefs = (html) => [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);

test("public pages load one Google tag with storage disabled; sensitive flows stay isolated", () => {
  const url = "https://www.googletagmanager.com/gtm.js?id=GTM-PC5C2CTP";
  for (const lang of ["", "en/"]) {
    for (const folder of ["", "mobile/", "privacy/", "terms/", "refunds/", "iphone/"]) {
      const page = lang + folder + "index.html";
      const html = read(page);
      const head = html.split("</head>")[0];
      assert.equal(html.split("googletagmanager.com/gtm.js").length, 2, page);
      assert.ok(head.includes(url), page);
      const context = { dataLayer: [] };
      context.window = context;
      const scripts = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
      runInNewContext(scripts[0], context);
      const [consent, init] = context.dataLayer;
      assert.equal(consent[0], "consent");
      assert.equal(consent[1], "default");
      for (const key of ["analytics_storage", "ad_storage", "ad_personalization", "ad_user_data"])
        assert.equal(consent[2][key], "denied", page);
      assert.equal(init[0], "js");
      if (folder === "iphone/") {
        const tags = [];
        context.document = { createElement: () => ({}), head: { append: tag => tags.push(tag) } };
        context.location = { hash: "#ttsp1." + "a".repeat(64) + "." + "b".repeat(64) };
        runInNewContext(scripts[1], context);
        assert.equal(tags.length, 0, page);
        context.location.hash = "";
        runInNewContext(scripts[1], context);
        assert.deepEqual(tags, [{ async: true, src: url }], page);
      } else {
        assert.ok(head.indexOf('<script async src="' + url + '">') > head.indexOf(scripts[0]), page);
      }
    }
    for (const folder of ["account/", "account/recovery/", "account/iphone/"])
      assert.doesNotMatch(read(lang + folder + "index.html"), /googletagmanager|gtag\(/);
  }
  assert.doesNotMatch(read("pay/index.html"), /googletagmanager|gtag\(/);
});

test("Minecraft gallery matches the eight client modes, access limits and site languages", () => {
  const modes = [
    ["tnt", "TNT Box"], ["sandbox", "Sand Box"], ["farm", "Farm"], ["survival", "Survival"],
    ["oneblock", "One Block"], ["parkour", "Parkour"], ["dropper", "Dropper"], ["eraser", "Eraser"],
  ];
  for (const [page, language] of PAGES.slice(0, 2)) {
    const html = read(page);
    assert.match(html, /id="module-minecraft"[^>]*href="#minecraft"/);
    assert.equal(hrefs(html).filter(h => h === "#minecraft").length, 2);
    const gallery = html.split('<section id="minecraft"')[1].split("</section>")[0];
    const mosaic = html.split('<div class="mc-mosaic"')[1].split('</div>')[0];
    const cards = [...gallery.matchAll(/<article id="minecraft-(\w+)"[\s\S]*?<\/article>/g)];
    assert.equal(cards.length, modes.length);
    for (const [i, [card, key]] of cards.entries()) {
      assert.ok(card.includes('>' + modes[i][1] + '</h3>'));
      assert.equal(key, modes[i][0]);
      const original = '/minecraft/' + key + '.jpg" alt="" width="500" height="889" loading="lazy"';
      assert.ok(card.includes(original) && mosaic.includes(original), key);
      assert.ok(card.includes('data-mc-copy="' + key + '"'));
      assert.equal(card.includes('mc-access--free'), i < 5);
      assert.equal(card.includes('data-mc-copy="trial"'), i >= 5);
    }
    const fields = [...gallery.matchAll(/data-mc-copy="(\w+)" data-no-i18n>([^<]+)</g)]
      .map(([, key, source]) => ({ dataset: { mcCopy: key }, source }));
    assert.equal(fields.length, 12);
    let change;
    const document = {
      documentElement: { lang: language },
      querySelectorAll: () => fields,
      addEventListener(name, handler) { if (name === "tikteam-language-changed") change = handler; },
    };
    runInNewContext(read("assets/js/minecraft.js"), { document });
    for (const f of fields) assert.equal(f.textContent, f.source);
    for (const { code } of JSON.parse(read("assets/i18n/languages.json"))) {
      document.documentElement.lang = code;
      change();
      assert.ok(fields.every(f => f.textContent?.trim()), code);
      if (code !== language) assert.notEqual(fields[0].textContent, fields[0].source, code);
    }
  }
});

test("module previews retain their artwork, proportions and on-demand descriptions", () => {
  for (const page of ["index.html", "en/index.html"]) {
    const previews = [
      ["avatar-overlay", "avatar-description", "v33", 800, 420, "v34"], ["battle-overlay", "battle-description", "v32", 800, 420],
      ["tikdonate", "donate-description", "v32", 800, 420], ["dead-as-disco", "disco-description", "v6", 1920, 1080],
      ["sor4", "sor4-description", "v1", 1920, 1080],
    ];
    for (const [id, description, version, width, height, webVersion = version] of previews) {
      const card = read(page).split('<article id="module-' + id + '"')[1].split("</article>")[0];
      assert.ok(card.includes(`width="${width}" height="${height}" muted playsinline loop preload="none"`));
      assert.doesNotMatch(card, /<video\b[^>]*\bcontrols\b/);
      assert.ok(card.includes('aria-describedby="' + description + '"'));
      assert.ok(card.includes('<p class="sr-only" id="' + description + '">'));
      const cover = card.match(/poster="([^"]+)"/)[1];
      assert.equal(resolve(SITE, dirname(page), cover), join(SITE, "assets/promo", id + "-" + version + (["dead-as-disco", "sor4"].includes(id) && page.startsWith("en/") ? "-en" : "") + ".webp"));
      const sources = [...card.matchAll(/<source [^>]*src="([^"]+)"/g)].map(m => resolve(SITE, dirname(page), m[1]));
      const variant = id === "battle-overlay" ? "original" : "web";
      const file = id + "-" + webVersion + "-" + variant + ".mp4";
      assert.deepEqual(sources, [join(SITE, "assets/promo", file)]);
      assert.doesNotMatch(card, /<source\b[^>]*\bmedia=/);
      assert.ok(sources.every(path => existsSync(path)));
    }
  }
});

test("every page links the account area in the header, the mobile menu and the footer", () => {
  for (const [page, lang] of PAGES) {
    const html = read(page);
    const url = ACCOUNT[lang], label = LABEL[lang];
    assert.ok(html.includes(`<a class="btn btn--small top__account" href="${url}">${label}</a>`), `${page}: header button`);
    const menu = /<details class="menu">[\s\S]*?<\/details>/.exec(html)?.[0];
    assert.ok(menu, page + ": mobile menu");
    assert.ok(menu.includes(`<a class="btn btn--small menu__account" href="${url}">${label}</a>`), `${page}: menu entry`);
    const foot = /<p class="foot__links">[\s\S]*?<\/p>/.exec(html)?.[0];
    assert.ok(foot?.includes(`<a href="${url}">${label}</a>`), `${page}: footer link`);
    // The menu repeats exactly the section links of the desktop header.
    const nav = /<nav class="nav" aria-label="[^"]+">([\s\S]*?)<\/nav>/.exec(html)[1];
    const sections = (block) => [...block.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => m[1] + " " + m[2]);
    assert.deepEqual(sections(menu), sections(nav), page + ": menu has the header's sections");
    assert.match(menu, /<summary class="menu__toggle">[\s\S]*<span class="sr-only">(Меню|Menu)<\/span><\/summary>/, page + ": named toggle");
  }
});

test("account links go only to the hosted account area, in the page's language", () => {
  for (const [page, lang] of PAGES) {
    const html = read(page);
    const accountLinks = hrefs(html).filter((h) => /account/i.test(h) && /^https?:/.test(h));
    assert.ok(accountLinks.length >= 3, page);
    const billing='https://account.tikteam.live/billing/';
    for (const href of accountLinks)
      assert.ok([ACCOUNT[lang], ACCOUNT[lang] + "#referrals", ACCOUNT[lang] + "#partner", billing].includes(href), `${page}: ${href}`);
    // No embedding and no sign-in forms on the main site; no test or local hosts.
    assert.doesNotMatch(html, /<iframe|<form|<input/i, page + ": no embedded account or forms");
    assert.doesNotMatch(html, /localhost|127\.0\.0\.1|web-test|api-test|api\.tikteam\.live|(?<!account\.)tikteam\.live\/(en\/)?account/i, page + ": no old or test hosts");
    // Public downloads already exist; localization must keep their trusted destinations.
    for(const href of hrefs(html).filter(h=>/\/download|\.exe$|\.zip$|\.msi$/i.test(h))){
      const url=new URL(href);
      assert.equal(url.protocol,'https:',page+': HTTPS download');
      assert.ok((url.hostname==='github.com' && url.pathname.startsWith('/etologin/Tikteam-site/releases/download/')) ||
        (url.hostname==='updates.tikteam.live' && url.pathname==='/TikTeam.Setup.exe'),page+': known download destination');
    }
  }
});

test("home pages preserve the published installer and hosted subscription links", () => {
  const ru = read("index.html"), en = read("en/index.html");
  assert.ok(ru.includes(`<a class="btn" href="${ACCOUNT.ru}">Создать аккаунт</a>`));
  assert.ok(en.includes(`<a class="btn" href="${ACCOUNT.en}">Create an account</a>`));
  const installer=html=>hrefs(html).filter(h=>h.startsWith('https://github.com/etologin/Tikteam-site/releases/download/') && h.endsWith('/TikTeam.Setup.exe'));
  assert.equal(installer(ru).length,1);
  assert.deepEqual(installer(en),installer(ru),'both languages download the same installer');
  const version = installer(ru)[0].match(/\/client-v(\d+\.\d+\.\d+)\/TikTeam\.Setup\.exe$/)?.[1];
  assert.ok(version, 'the installer URL is pinned to a release version');
  for (const html of [ru, en]) {
    assert.ok(html.includes('class="hero__note">TikTeam ' + version + ' '), 'the download and displayed version agree');
    assert.ok(hrefs(html).includes('https://updates.tikteam.live/TikTeam.Setup.exe'), 'the update server remains a second download source');
  }
  assert.ok(ru.includes('https://account.tikteam.live/billing/'));
  assert.ok(en.includes('https://account.tikteam.live/billing/'));
});

test("home pages and the 32 language dictionaries consistently use Battle Overlay", () => {
  for (const page of ["index.html", "en/index.html"]) {
    const html = read(page);
    assert.equal([...html.matchAll(/<h3>Battle Overlay<\/h3>/g)].length, 2, page);
    assert.doesNotMatch(html, /TikTok Overlay/i, page);
  }
  const languages = JSON.parse(read("assets/i18n/languages.json"));
  assert.equal(languages.length, 32);
  for (const { code } of languages) {
    const dictionary = read(`assets/i18n/${code}.js`);
    assert.doesNotMatch(dictionary, /TikTok Overlay/i, code);
    if (code !== "ru") assert.match(dictionary, /Battle Overlay/, code);
  }
});

test("the free trial can be found from either home page and read in every site language", () => {
  const russian = read("index.html");
  const english = read("en/index.html");
  const aliases = JSON.parse(read("assets/js/language-aliases.js").split(" = ")[1].trim().replace(/;$/, ""));
  function copy(html) {
    const section = html.match(/<section id="trial"[\s\S]*?<\/section>/)[0];
    assert.equal(hrefs(html).filter(href => href === "#trial").length, 2);
    assert.equal((section.match(/<dt>/g) ?? []).length, 4);
    assert.ok(section.includes("Corgi · Whale Diving · Leon the Kitten"));
    return [...section.matchAll(/<(h2|p|dd)\b[^>]*>([^<]+)<\/\1>/g)].map(m => m[2]);
  }
  const ru = copy(russian), en = copy(english);
  assert.ok(ru.some(text => text.includes("Попробовать бесплатно на 7 дней")));
  assert.equal(ru.length, en.length);
  for (const { code } of JSON.parse(read("assets/i18n/languages.json"))) {
    if (code === "ru") continue;
    const ctx = {};
    runInNewContext(read("assets/i18n/" + code + ".js"), ctx);
    const dictionary = ctx.TikTeamSiteDictionaries[code];
    ru.forEach((source, i) => {
      if (source === en[i]) return;
      assert.equal(aliases[en[i]], source);
      assert.ok(dictionary[source]?.trim(), code + ": " + source);
      if (code === "en") assert.equal(dictionary[source], en[i]);
    });
  }
});

/** File a relative link of a page points to; directory links mean their index.html. */
function target(page, path) {
  if (!path) return join(SITE, page);
  const file = join(dirname(join(SITE, page)), path);
  return path.endsWith("/") ? join(file, "index.html") : file;
}

test("every internal link and anchor resolves", () => {
  for (const [page] of PAGES) {
    for (const href of hrefs(read(page))) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [path, fragment] = href.split("#");
      const file = target(page, path.split("?")[0]);
      assert.ok(existsSync(file), `${page}: ${href} → ${file}`);
      if (fragment) assert.ok(readFileSync(file, "utf8").includes(`id="${fragment}"`), `${page}: #${fragment} in ${file}`);
    }
  }
});

test("the menu script stays tiny and local: no storage, cookies or network", () => {
  const script = readFileSync(join(SITE, "assets", "js", "menu.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(script, /localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|innerHTML|eval\(/);
  for (const [page] of PAGES) assert.match(read(page), /<script src="(\.\.\/)*assets\/js\/menu\.js" defer><\/script>/, page);
});

test("the smartphone link offers the Android installer and the iPhone setup guide", () => {
  for (const prefix of ["", "en/"]) {
    const home = read(prefix + "index.html");
    const mobile = read(prefix + "mobile/index.html");
    const actions = home.split('<div class="hero__cta">')[1].split('</div>')[0];
    assert.match(actions, /^\s*<a class="btn buy-cta" href="https:\/\/account\.tikteam\.live\/billing\/">/);
    assert.ok(actions.includes(prefix ? 'Buy subscription' : 'Купить подписку'));
    assert.match(actions, /class="btn trial-cta" href="#trial">/);
    assert.deepEqual(hrefs(home).filter(href => href === "mobile/"), Array(4).fill("mobile/"));
    assert.ok(!hrefs(home).some(href => href.endsWith(".apk") || href === "iphone/"));
    assert.match(mobile, /https:\/\/updates\.tikteam\.live\/android\/TikTeam-Android-[\d.]+\.apk/);
    assert.ok(hrefs(mobile).includes("/" + prefix + "iphone/"));
    assert.equal((mobile.match(/<h2>Android<\/h2>|<h2>iPhone<\/h2>/g) ?? []).length, 2);
    assert.ok(mobile.includes("/assets/js/language.js"));
  }
});

test("the iPhone guide uses the public iCloud template and hands off only setup links", () => {
  const template = "https://www.icloud.com/shortcuts/089a4fbe013540ba83929644e2ab9e03";
  for (const page of ["iphone/index.html", "en/iphone/index.html"]) {
    const html = read(page);
    assert.ok(hrefs(html).includes(template), page);
    assert.ok(hrefs(html).includes("/assets/js/iphone-setup.js"), page);
    assert.match(html, /<meta name="referrer" content="no-referrer">/);
  }
  const script = read("assets/js/iphone-setup.js");
  const go = (hash) => {
    const calls = [];
    runInNewContext(script, { window: { location: { hash, replace: url => calls.push(url) } } });
    return calls;
  };
  const code = "ttsp1." + "a".repeat(64) + "." + "b".repeat(64);
  assert.deepEqual(go("#" + code), ["https://api.tikteam.live/api/tikdonate/shortcuts/v1/setup#" + code]);
  assert.deepEqual(go(""), []);
  assert.deepEqual(go("#https://example.com/"), []);
  assert.deepEqual(go("#" + code.replace("ttsp1.", "ttsc1.")), []);
});

test("Battle Overlay trial matches the full catalog on both entry pages", () => {
  for (const [page, label] of [["index.html", "Все паки и эффекты"], ["en/index.html", "All packs and effects"]]) {
    const html = readFileSync(join(SITE, page), "utf8");
    assert.ok(html.includes('<dt>Battle Overlay</dt><dd>' + label + '</dd>'));
    const row = html.match(/<tr><th scope="row">Battle Overlay<\/th>(.*?)<\/tr>/)[1];
    assert.equal([...row.matchAll(/<td>(.*?)<\/td>/g)][1][1], label);
  }
});
