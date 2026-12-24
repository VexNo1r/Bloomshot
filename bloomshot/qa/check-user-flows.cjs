'use strict';
// Actual Chromium controls in disposable profiles: no QA start hooks, store mock or player data.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'), output = path.resolve(__dirname, '../../../../outputs/bloomshot-user-flows');
const files = fs.readdirSync(root).filter(name => /\.(js|html|css)$/.test(name));
const hashes = () => Object.fromEntries(files.map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')]));
const before = hashes(), rows = [], errors = [], external = [];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let browser;
async function main() {
  fs.mkdirSync(output, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.BLOOMSHOT_CHROME || (fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined) });
  for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage(), key = `${viewport.width}x${viewport.height}`;
    page.on('pageerror', error => errors.push({ size: key, message: error.message }));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost') { external.push(url.origin); await route.abort(); return; }
      const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { await route.fulfill({ status: 404 }); return; }
      await route.fulfill({ contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await page.addInitScript(() => {
      if (!localStorage.getItem('bloomshot.qa.v1')) localStorage.setItem('bloomshot.qa.v1', JSON.stringify({ version: 1, tutorial: true, settings: { sound: false, music: false, motion: true, haptics: false } }));
      localStorage.setItem('bloomshot.save.v1', 'normal-player-save-is-untouched');
    });
    await page.clock.install({ time: new Date('2026-10-14T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-10-14T12:00:05Z'));
    const advance = ms => page.clock.runFor(ms);
    const click = async selector => { await page.locator(selector).click(); await advance(400); };
    const state = () => page.evaluate(() => window.bloomshotState);
    const check = (label, condition) => { assert(condition, `${key}: ${label}`); rows.push({ size: key, label }); };
    await page.goto('http://localhost/?qa', { waitUntil: 'networkidle' }); await advance(1500);
    check('a returning player lands on the Play home', (await state()).route === 'home' && await page.locator('#home-continue').isVisible());
    check('the Play home names what to play next', (await page.locator('#home-continue-title').textContent()) === 'Level 1');
    check('the Play home shows Bloom Rank', /^Bloom Rank 1/.test((await page.locator('#home-rank').getAttribute('aria-label')) || await page.locator('#home-rank').innerText()));
    await click('#home-rank'); check('Bloom Rank opens the Style panel', await page.locator('#style-dialog').evaluate(el => el.open) && await page.locator('#style-trails .style-option').count() >= 6);
    await click('#close-style'); check('the Style panel closes back to home', (await state()).route === 'home');
    await click('#home-levels'); check('the Levels map is one tap away', (await state()).route === 'levels');
    if (viewport.width < 500) {
      await page.setViewportSize({ width: viewport.height, height: viewport.width }); await advance(300);
      check('the sideways note on the map asks to turn upright to play', await page.locator('#orientation-paused').textContent() === 'Turn your phone upright to play.' && await page.locator('#orientation-note').isVisible());
      await page.setViewportSize(viewport); await advance(300);
    }
    await click('[data-depth="2"]'); check('locked level does not start', (await state()).route === 'levels');
    await click('[data-depth="1"]'); await advance(1800);
    check('actual level button starts level one', (await state()).level === 1 && (await state()).route === 'game');
    await page.locator('#game-canvas').focus(); await page.keyboard.press('Space'); await advance(250);
    check('keyboard launches a seed', (await state()).started && (await state()).balls > 0);
    const board = await page.locator('#game-canvas').boundingBox();
    await page.mouse.move(board.x + board.width * .3, board.y + board.height * .35);
    await page.mouse.down(); await advance(100); await page.mouse.up(); await advance(150);
    check('touch-style aim/release keeps play active', (await state()).status === 'flying');
    // Turning the phone sideways mid-run pauses it: upright again, the Paused card waits and play counts back in.
    const note = () => page.locator('#orientation-paused').textContent();
    if (viewport.width < 500) {
      await page.setViewportSize({ width: viewport.height, height: viewport.width }); await advance(300);
      const sideways = await state();
      check('the sideways note says the run is paused', await note() === 'Your game is paused.');
      await advance(1500); await page.setViewportSize(viewport); await advance(300);
      check('upright again shows the Paused card', await page.locator('#pause-dialog').evaluate(el => el.open));
      await advance(1500);
      check('play stays still behind the Paused card after rotating back', Math.abs((await state()).elapsed - sideways.elapsed) < .5);
      await click('#pause-resume');
      check('resuming after the turn counts in', await page.locator('#resume-count').isVisible());
      await advance(2400); check('play moves again after the count', (await state()).elapsed > sideways.elapsed);
    }
    // The slim game HUD keeps back, pause and the score: Settings, sound and How to play open from the Paused card.
    check('the slim HUD has no sound, help or settings button in play', !await page.locator('#settings-btn').isVisible() && !await page.locator('#help-btn').isVisible() && !await page.locator('#sound-btn').isVisible());
    await click('#pause-btn'); await click('#pause-settings'); const stopped = await state(); await advance(2500);
    check('settings pauses falling flowers', (await state()).elapsed === stopped.elapsed && JSON.stringify((await state()).buds) === JSON.stringify(stopped.buds));
    await click('#privacy-btn');
    check('privacy opens inside app', await page.locator('#privacy-dialog').evaluate(el => el.open));
    const policy = await page.frameLocator('#privacy-dialog iframe').locator('body').innerText();
    check('policy has owner-confirmed email and date', policy.includes('hello@harborlineleadrecovery.com') && policy.includes('October 14, 2026'));
    await click('#close-privacy'); await click('#toggle-motion'); await click('#close-settings'); await advance(500);
    check('closing settings goes back to the Paused card', await page.locator('#pause-dialog').evaluate(el => el.open) && (await state()).elapsed === stopped.elapsed);
    await click('#pause-sound'); check('the Paused card turns sound on and off', await page.evaluate(() => JSON.parse(localStorage.getItem('bloomshot.qa.v1')).settings.sound === true) && (await page.locator('#pause-sound-label').textContent()) === 'Sound on');
    await click('#pause-sound'); check('the Paused card turns sound off again', await page.evaluate(() => JSON.parse(localStorage.getItem('bloomshot.qa.v1')).settings.sound === false));
    await click('#pause-resume');
    check('animation preference persists', await page.evaluate(() => JSON.parse(localStorage.getItem('bloomshot.qa.v1')).settings.motion === false));
    const pixels = await page.locator('#life-canvas').evaluate(canvas => { const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < data.length; i += 4) if (data[i]) return true; return false; });
    check('animation-off removes scene visitors', !pixels);
    check('closing settings counts back in before play moves', await page.locator('#resume-count').isVisible() && (await state()).elapsed === stopped.elapsed);
    await advance(1200); check('closing settings resumes play after the count', (await state()).elapsed > stopped.elapsed);
    await click('#pause-btn'); await click('#pause-help'); check('help opens during play from the Paused card', await page.locator('#help-dialog').evaluate(el => el.open));
    await page.keyboard.press('Escape'); await advance(250);
    check('Escape dismisses help', !await page.locator('#help-dialog').evaluate(el => el.open));
    check('closing help leaves the Paused card', await page.locator('#pause-dialog').evaluate(el => el.open));
    await click('#pause-resume'); check('resuming counts back in', await page.locator('#resume-count').isVisible());
    await advance(1500);
    await click('#back-btn'); check('exit returns to map', (await state()).route === 'levels');
    await click('#resume-btn'); check('resume restores the active level', (await state()).route === 'game' && (await state()).level === 1);
    await click('#back-btn'); await click('#garden-btn'); check('garden navigation works', (await state()).route === 'garden');
    // The Hedge Garden waits, locked, under Decorate; a tap on a topiary says how to open it and buys nothing.
    check('the Hedge Garden shows locked on a new meadow', await page.locator('#hedge-panel').evaluate(el => el.classList.contains('locked')) && await page.locator('#hedge-lock').isVisible());
    await click('[data-hedge="bunny"]');
    check('a locked topiary says to finish the meadow', (await page.locator('#toast').textContent()).includes('Finish your meadow to open the Hedge Garden.')
      && await page.evaluate(() => !(JSON.parse(localStorage.getItem('bloomshot.qa.v1')).garden?.hedges || []).length));
    await click('#puzzle-section summary'); await click('[data-level="1"]'); check('garden puzzle starts from its card', (await state()).route === 'game' && (await state()).level === 1);
    await click('#back-btn'); await click('#collection-btn'); check('collection opens', (await state()).route === 'collection');
    for (const world of ['moon', 'koi']) {
      await click('#worlds-btn'); await click(`[data-world="${world}"]`);
      check(`${world} details open`, await page.locator('#world-dialog').evaluate(el => el.open));
      await click('#world-preview-btn'); await advance(500);
      check(`${world} free board starts`, (await state()).route === 'game' && String((await state()).level).startsWith(world + '-'));
      await click('#back-btn');
      check(`${world} board returns to its garden card`, (await state()).route === 'worlds' && await page.locator('#world-dialog').evaluate(el => el.open));
      await click('#close-world');
    }
    await click('#rush-btn'); check('Play goes to the Play home', (await state()).route === 'home');
    await click('#home-levels');
    check('the Rush card names today\'s meadow', await page.locator('#levels-rush-day').isVisible() && /^Today's meadow: [A-Z][a-z]+ [A-Z][a-z]+$/.test(await page.locator('#levels-rush-day').textContent()));
    await click('#levels-rush-btn'); await advance(1500);
    check('endless Rush starts', (await state()).route === 'game' && (await state()).level === 'rush');
    const rushBoard = await page.locator('#game-canvas').boundingBox(), target = (await state()).buds.find(bud => !bud.bloomed && !bud.gift);
    await page.mouse.click(rushBoard.x + target.x / 420 * rushBoard.width, rushBoard.y + target.y / 560 * rushBoard.height); await advance(2000);
    check('an aimed shot earns real progress', (await state()).score > 0);
    await click('#restart-btn'); check('restart asks before discarding a run', await page.locator('body').getAttribute('data-restart') === 'armed');
    await click('#restart-btn'); check('confirmed restart resets the run', !(await state()).started && (await state()).wave === 1);
    await page.goto('http://localhost/?qa&alllevels', { waitUntil: 'networkidle' }); await advance(300);
    await click('[data-depth="10"]'); check('review link opens final level', (await state()).level === 10 && (await state()).reviewAll);
    await page.screenshot({ path: path.join(output, `${key}-final-level.png`) });
    await page.goto('http://localhost/?qa&alllevels&bosses', { waitUntil: 'networkidle' }); await advance(300);
    await click('[data-depth="1"]'); check('boss-review link starts a real guardian encounter', (await state()).wave === 10 && (await state()).bossReached && (await state()).reviewBosses);
    await page.goto('http://localhost/?qa', { waitUntil: 'networkidle' }); await advance(300);
    check('reload keeps animation preference', await page.evaluate(() => document.body.classList.contains('reduce-motion')));
    check('review and QA never overwrite normal progress', await page.evaluate(() => localStorage.getItem('bloomshot.save.v1') === 'normal-player-save-is-untouched'));
    check('all screens fit without horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
    // The Guardian Hall with real taps: hidden until a guardian is beaten, then a card on the map, a locked guardian that
    // stays put, a rematch on the guardian's wave, and Pause and Back leading to the Hall.
    check('no Guardian Hall before a guardian is beaten', await page.locator('#hall-btn').isHidden());
    await page.evaluate(() => { const save = JSON.parse(localStorage.getItem('bloomshot.qa.v1')); save.depths = { 1: { stars: 3, best: 3000, wave: 10 }, 2: { stars: 1, best: 900, wave: 10 } }; localStorage.setItem('bloomshot.qa.v1', JSON.stringify(save)); });
    await page.goto('http://localhost/?qa', { waitUntil: 'networkidle' }); await advance(300);
    check('with level 2 still to clear, Continue offers it', (await page.locator('#home-continue-title').textContent()) === 'Level 3');
    await click('#home-levels');
    check('the Guardian Hall card shows once a guardian is beaten', await page.locator('#hall-btn').isVisible());
    await click('#hall-btn'); check('the Guardian Hall opens', (await state()).route === 'hall' && await page.locator('.hall-card').count() === 10);
    await page.locator('.hall-card.locked').first().click(); await advance(300);
    check('a locked guardian has no button and starts nothing', (await state()).route === 'hall' && await page.locator('[data-hall="3"]').count() === 0);
    await click('[data-hall="2"]'); await advance(1500);
    check('Rematch starts the guardian wave with three lives', (await state()).route === 'game' && (await state()).hallRun && (await state()).wave === 10 && (await state()).lives === 3);
    await page.locator('#game-canvas').focus(); await page.keyboard.press('Space'); await advance(400);
    check('the rematch clock runs from the first seed', (await state()).hallTime > 0 && /^0:0\d$/.test(await page.locator('#score-value').innerText()) && (await page.locator('#level-label').innerText()) === 'Guardian Hall');
    await click('#pause-btn'); check('the Paused card offers the Hall', (await page.locator('#pause-levels').innerText()) === 'Hall');
    await click('#pause-levels'); check('Pause goes back to the Hall', (await state()).route === 'hall' && (await page.locator('[data-hall="2"]').innerText()) === 'Resume');
    await click('[data-hall="2"]'); await advance(2500); await click('#back-btn');
    check('Back goes to the Hall', (await state()).route === 'hall');
    await click('#hall-back'); check('the Hall goes back to the Levels map', (await state()).route === 'levels');
    check('a rematch saves no level run and changes no stars', await page.evaluate(() => { const save = JSON.parse(localStorage.getItem('bloomshot.qa.v1')); return !save.run && save.depths[2].stars === 1 && !save.hall; }));
    // The wave picker with real taps: the Waves button beside a cleared level opens ten chips; a pick starts that wave.
    check('cleared levels show a Waves button and a locked one does not', await page.locator('[data-waves="2"]').isVisible() && await page.locator('[data-waves="3"]').count() === 0);
    await click('[data-waves="2"]');
    check('Waves opens the wave picker with ten waves', await page.locator('#waves-dialog').evaluate(el => el.open) && await page.locator('#waves-grid .wave-chip').count() === 10);
    await page.locator('#waves-dialog').screenshot({ path: path.join(output, `${key}-wave-picker.png`) });
    await click('[data-wave="5"]'); await advance(1500);
    check('a picked wave starts there with three fresh lives', (await state()).route === 'game' && (await state()).level === 2 && (await state()).wave === 5 && (await state()).lives === 3 && !await page.locator('#waves-dialog').evaluate(el => el.open));
    await click('#back-btn'); check('the picked run waits on the map like any run', (await state()).route === 'levels' && await page.locator('#resume-btn').isVisible());
    // Reloaded, the kept run is only a save: leaving the page later writes nothing over the next step's edited save.
    await page.goto('http://localhost/?qa', { waitUntil: 'networkidle' }); await advance(300);
    check('a picked-wave run is offered again after a reload', await page.evaluate(() => JSON.parse(localStorage.getItem('bloomshot.qa.v1')).run?.from === 5));
    // A finished meadow opens the Hedge Garden: a real tap trims the bunny once, and too few seeds trims nothing.
    await page.evaluate(() => { const save = JSON.parse(localStorage.getItem('bloomshot.qa.v1')); delete save.run;
      save.garden = { version: 1, seeds: 200, levels: { sunbell: 3, coral: 3, lilac: 3, honey: 3, moon: 3, dawn: 3 }, decor: ['bench', 'birdhouse', 'lilies', 'beehive', 'lanterns', 'tree'] };
      localStorage.setItem('bloomshot.qa.v1', JSON.stringify(save)); });
    await page.goto('http://localhost/?qa', { waitUntil: 'networkidle' }); await advance(300);
    await click('#garden-btn');
    check('a finished meadow opens the Hedge Garden', await page.locator('#hedge-panel').evaluate(el => !el.classList.contains('locked')) && await page.locator('#hedge-lock').isHidden());
    await click('[data-hedge="bunny"]'); await advance(1200);
    const hedgeSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('bloomshot.qa.v1')).garden);
    check('tapping the hedge bunny trims it for 180 seeds', JSON.stringify((await hedgeSave()).hedges) === '["bunny"]' && (await hedgeSave()).seeds === 20
      && (await page.locator('#hedge-count').textContent()) === '1/8 trimmed' && (await page.locator('#hedge-canvas').getAttribute('data-trimmed')) === '1');
    await page.locator('#hedge-panel').screenshot({ path: path.join(output, `${key}-hedge-garden.png`) });
    await click('[data-hedge="swan"]');
    check('too few seeds trims nothing and says how many more', (await page.locator('#toast').textContent()) === '220 more seeds for the hedge swan.' && (await hedgeSave()).hedges.length === 1);
    await context.close(); console.log(`Checked real controls at ${key}`);
  }
  assert.deepEqual(errors, [], 'no browser runtime exceptions'); assert.deepEqual(external, [], 'no external service or tracking requests');
  assert.deepEqual(hashes(), before, 'verified sources stayed unchanged');
  fs.writeFileSync(path.join(output, 'RESULTS.json'), JSON.stringify({ passed: rows.length, failed: 0, sourceHashes: before, scope: 'Real Chromium controls at phone/tablet size in disposable profiles; no physical iPhone or native-store test.', rows }, null, 2) + '\n');
  console.log(`PASS: ${rows.length} real-control checks`);
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); });
