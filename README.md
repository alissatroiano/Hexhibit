# Hexhibit

![Alt text](assets/images/favicon.png) ![Alt text](assets/images/hexhibit-logo.png)

Live: [GitHub Pages](https://alissatroiano.github.io/Hexhibit/) | Judge demo: [After-Hours directly](https://alissatroiano.github.io/Hexhibit/play.html?mode=afterhours)


Hexhibit is a haunted art-history mystery that builds visual literacy. It was built for Kiroween 2026 (Costume Contest category). It is made for art-history learners (AP Art History, intro college) and curious museum visitors.
People give a masterpiece about 20 seconds. Smith & Smith (2001) measured a mean of 27.2 seconds and a median of 17 seconds at the Met, and [Smith, Smith, & Tinio (2017)](https://doi.org/10.1037/aca0000049) measured a median of 21 seconds at the Art Institute of Chicago. Hexhibit slows that down.

By day (Daylight mode) the player explores an isometric gallery, inspects artworks and reads the plaques at their own pace. After dark (After-Hours mode) the same room is sealed, and each painting opens a puzzle built from the details on its plaque. Each solved puzzle reveals one digit of the door code, and the code is new for every game. Enter the code to escape, then optionally return to the gallery. In Daylight mode the exit door stays closed, and its message (the `exitClosed` key under `messages`) tells the player to study the paintings first.
Everything runs in the browser from static files. There are no accounts, no tracking and no build step, and students never touch a backend. The gallery and the corridor both use CSS 3D transforms.

## Two visual architectures

The two modes are two different views, not one view with a color swap.

- **Daylight mode** (`data-theme="light"`) is a bright isometric corner gallery (`#daylight-gallery`) with a floor, two walls, wall sconces, spotlights and one framed painting per artwork. Select a frame to read its plaque and study it.
- **After-Hours mode** (`data-theme="dark"`) is the first-person 3D corridor (`#stage`). The camera always starts at the entrance, and the paintings are the haunted versions of the same artworks.

Switching to After-Hours is one-way. The "Enter After-Hours Escape â†’" button asks for confirmation first. The player can return to the gallery after escaping, or earlier through Help, then "Abandon escape", which deletes all progress and the door code (it asks for a second click to confirm).

### Flashlight

In After-Hours mode the corridor is dark, and a flashlight beam follows the pointer to light what is under it. The beam is a visual aid only. Every painting and the door stay in the page and reachable by keyboard and screen reader, whether or not the beam is over them.

Keyboard alternative: press Tab to move focus to a painting or the door. The camera walks to it and the beam centers on the focused element, so keyboard players see it lit. With `prefers-reduced-motion` the beam's easing is removed, but focus still lights the element.

### Session lock-in

While a player is in After-Hours mode, the in-progress game (door code, solved puzzles and hints used) is kept in `sessionStorage`. Reloading the tab keeps the player in After-Hours instead of releasing them to the gallery. The saved game is used only if its artwork ids match the loaded exhibition. It is removed as soon as the player escapes, and it goes away when the tab closes. It is never put in the URL, and the app works when storage is unavailable.

### Judge demo link

`play.html?mode=afterhours` starts straight in After-Hours mode. This link skips the confirmation dialog, because opening the explicit URL counts as the player's consent. The "Enter Hexhibit" link on the landing page still opens the game in Daylight mode. Locally: `http://localhost:8080/play.html?mode=afterhours`.

## Run it

Serve the repository folder with any static server and open the printed address:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080/` for the landing page, or go straight to the game at `http://localhost:8080/play.html`. Any other static server works too (for example VS Code Live Server).

Opening `index.html` or `play.html` by double-click (`file://`) is not supported. The app loads its ES modules and the exhibition JSON with `fetch`, and browsers block both for `file://` pages.

## Landing page and game

- **Landing page (`index.html`).** The first page visitors see. An intro video plays over the page, then fades away to reveal the landing content. Its styles are in `assets/css/landing.css` and its intro logic is in `assets/js/landing.js`.
- **Game (`play.html`).** The playable gallery and escape room. The "Enter Hexhibit" button on the landing page opens it in a new tab. `play.html` is the game entry point, so `index.html` is not the game.
- **Intro-video mute control.** The video starts muted so it can autoplay. The MUTE / UNMUTE button in the corner of the intro turns the sound on and off without restarting the video. The button reads UNMUTE while the video is muted and MUTE while sound is on. The Skip Intro button ends the intro right away and shows the landing content.

## Navigation and help

The fixed top bar shows progress and a Help button in both modes. Daylight Help explains how to play. In After-Hours the bar shows a static "Locked in" label, and Help opens a "How it works" panel with the controls, hint tips and an "Abandon escape" button that wipes progress and returns to the gallery. The panels are native `popover` elements, so they work without script and close with Esc. Fonts are Antonio (Google Fonts) and Phenomena (`fonts.cdnfonts.com`).

## Tests

```bash
npm install
node --test
```

`npm test` runs the same command. The tests cover the pure logic modules (exhibition validation, exhibition files, riddle answer normalization, state transitions, the door code generator and the haunt treatments) and run in Node without a browser.

Every test is listed in [TESTS.md](TESTS.md). `fast-check` is a dev-only dependency used by the property-based tests. The browser app never loads it, and `node_modules` is not needed to run the app.

## Repository layout

```text
index.html                    # landing page (intro video, "Enter Hexhibit")
play.html                     # the game page
assets/
  css/style.css               # game design tokens and styles
  css/gallery.css             # Daylight Gallery styles
  css/landing.css             # landing page styles
  images/hexhibit-logo.png    # wordmark
  images/favicon.png          # skull icon
  videos/hexhibit.mp4         # intro video
  js/
    landing.js                # landing page intro video, mute and skip
    main.js                   # game boot and wiring
    chrome.js                 # header and help wiring (progress dashes, Abandon escape)
    state.js                  # game state and transitions
    random.js                 # door code generator
    corridor.js               # After-Hours 3D corridor, camera, stops
    gallery.js                # Daylight Gallery: isometric corner gallery
    flashlight.js             # pointer-tracked flashlight beam
    haunt.js                  # runtime haunted treatments for paintings
    session.js                # sessionStorage lock-in
    image.js                  # image-then-gradient rule and path checks
    help.js                   # header and Help wiring, Abandon escape
    back-guard.js             # browser Back button guard
    modal.js                  # dialogs
    teacher.js                # Teacher Page logic (teacher.html only)
    content.js                # exhibition loading and validation
    puzzles/
      index.js                # puzzle registry
      riddle.js               # riddle puzzle
      choice.js               # multiple choice puzzle
content/
  default-exhibition.json     # the built-in lesson
  pop-exhibition.json         # second sample exhibition
  exhibition.schema.json      # documented exhibition schema
  catalog/collection.json     # every work in assets/images/art/ (facts, haunted pairs, tags, example themes)
  ui/teacher-ui.json          # UI strings for the Teacher Page
  generated/                  # rooms published by the Generation_Workflow (<Job_Id>.json)
teacher.html                  # Teacher Page (prompt form and job progress)
assets/css/teacher.css        # Teacher Page styles
netlify/functions/            # Generation_Gateway: generate-create.js, generate-status.js, lib/
.github/
  workflows/generate-room.yml # Generation_Workflow
  scripts/                    # workflow helpers, including kiro-run-flags.mjs
test/
  *.test.js                   # content, exhibition files, haunt, hygiene, properties, random, smoke, state
  helpers/                    # shared test sources and generators
package.json                  # test script and dev dependency
scripts/fetch-artworks.mjs    # downloads public-domain paintings and prints their metadata
.kiro/
  steering/                   # product, tech, structure and design rules
  specs/                      # requirements, design and tasks
  agents/museum-curator.json  # custom Kiro CLI agent that writes exhibitions
  agents/museum-curator-generate.json  # narrower agent for unattended generation runs
  hooks/validate-exhibition.kiro.hook  # runs the tests when content/*.json is saved
  settings/mcp.json           # fetch MCP server used by the agent
```

## Author an exhibition

All lesson text, artworks, puzzles, hints and messages live in a JSON file. Start from `content/default-exhibition.json`. The format is described in [`content/exhibition.schema.json`](content/exhibition.schema.json).

An exhibition needs a `title`, a `messages` object and 3 to 6 `artworks`. Each artwork has one `puzzle`. The default exhibition has 6 artworks, and an exhibition may have 3 to 6.

You do not author the door code. The game generates a new one each time the player steps inside, with one random digit per artwork (never all the same). The code is kept in memory only. It is not stored and it is not in the URL. A legacy `digit` field on a puzzle is optional, ignored if present, and never needs to be written.

A `riddle` puzzle accepts a text answer and any listed variants:

```json
{
  "id": "the-quiet-staircase",
  "title": "The Quiet Staircase",
  "artist": "E. Vance",
  "year": "1907",
  "medium": "Charcoal on paper",
  "size": "60 x 45 cm",
  "curatorNote": "Each step is drawn a little darker than the last.",
  "lesson": "An echo is sound that bounces off a surface and returns to your ears.",
  "colors": ["#4a4540", "#0d0c0b"],
  "puzzle": {
    "type": "riddle",
    "prompt": "I speak without a mouth and answer only when you call. What am I?",
    "answers": ["echo", "an echo"],
    "hint": "Try calling out in an empty stairwell.",
    "nudge": "Think of a sound that comes back to you.",
    "explanation": "An echo is your own sound reflected back from a surface."
  }
}
```

A `choice` puzzle lists `options` and the zero-based `correctIndex`:

```json
{
  "type": "choice",
  "prompt": "What mainly causes the ocean tides?",
  "options": ["The Moon's gravity", "Strong winds", "Ocean currents", "The Sun's heat"],
  "correctIndex": 0,
  "hint": "It is the bright thing that watches the shore at night.",
  "nudge": "Look up at the night sky for your answer.",
  "explanation": "The Moon's gravity pulls on the ocean and raises the tides."
}
```

The `choice` object goes in an artwork's `puzzle` field, the same way as in the riddle example.

### Artwork images (optional)

An artwork can carry these optional fields. `colors` stays required, so existing exhibitions remain valid, and the generated gradient is used whenever an image is missing or fails to load.

- `image`: a same-site relative path to the day image under `assets/images/art/`. Use public-domain works only.
- `hauntedImage`: the night variant for After-Hours mode, with the same path rules. It is allowed only when `image` is also set.
- `alt`: a text alternative describing the artwork.
- `credit`: the source and rights line shown on the plaque. **Required whenever `image` is set.** An exhibition with an `image` and no `credit` fails validation. Disclose any AI-assisted editing in the credit.

```json
{
  "image": "assets/images/art/the-quiet-staircase.jpg",
  "hauntedImage": "assets/images/art/the-quiet-staircase-haunted.jpg",
  "alt": "A charcoal drawing of a staircase that darkens with each step.",
  "credit": "E. Vance, 1907. Public domain. Source: Example Museum Open Access."
}
```

In After-Hours mode the corridor draws `hauntedImage` when set, else `image`, and applies its haunted look at runtime: each frame gets one of four CSS treatments (spectral inversion, charcoal, crimson fringe, drowned umbra), a slow breathing shadow, and stays dim until the flashlight beam passes over it. A new artwork needs only its day image; no edited copy is required. Reduced motion turns off the breathing and drift.
If an exhibition fails validation, Hexhibit shows a friendly message and falls back to the built-in lesson.

### Testing a different exhibition: `?exhibition=`

To try your own file without editing the default, add `?exhibition=<relative path>` to the game page address, for example `http://localhost:8080/play.html?exhibition=content/my-lesson.json`.

This is a testing aid, not a share link. It only loads files from the same site, so it does not let you send a lesson to someone else. The path is rejected, and the built-in lesson loads instead, if it:

- is empty
- is an absolute URL or has a URL scheme (such as `https:`)
- is protocol-relative (starts with `//`)
- contains a backslash
- contains a `..` segment
- contains percent-encoding, whitespace or control characters
- resolves to a different origin

If the path is valid but the file does not exist, the app falls back to the built-in lesson, and the browser console and network panel show a failed request for that file. This is expected.

## Curate with the museum-curator agent

`museum-curator` is a custom Kiro agent that acts as Hexhibit's Head Curator. It writes atmospheric Daylight plaques that plant the clues its After-Hours puzzles later ask about, so a player who read closely can solve them.

### How it was made

- **Agent definition.** `.kiro/agents/museum-curator.json` holds the name, description and system prompt. The prompt sets the theatrical, spooky-but-friendly voice and the hard rules: obey `content/exhibition.schema.json`, use local `assets/images/art/` paths only, never write door digits (the game generates the code), and use no emoji.
- **Context.** The agent loads `.kiro/steering/product.md`, `structure.md`, `tech.md`, `content/exhibition.schema.json` and `content/default-exhibition.json` as resources, so it starts every chat knowing the product rules and the data format.
- **Tools.** It can read files, write files (limited to `content/**` and `assets/images/art/**`) and run shell commands such as `node --test`.
- **Validation hook.** `.kiro/hooks/validate-exhibition.kiro.hook` runs `node --test` whenever a `content/*.json` file is saved. `test/exhibition-files.test.js` checks each exhibition for schema compliance, local image files that exist and carry credits, puzzle solvability, no `digit` or `doorCode` fields and no emoji.
- **Art sourcing.** `scripts/fetch-artworks.mjs` is a zero-dependency Node script. It searches the [Art Institute of Chicago API](https://api.artic.edu/docs/) for public-domain paintings, downloads six into `assets/images/art/`, re-checks each record, and prints metadata (title, artist, year, medium, size, credit) as JSON. Curator fields, puzzles and gradient colors are left as `TODO` placeholders for the curator to fill in.
- **Web access.** `.kiro/settings/mcp.json` configures the `fetch` MCP server (`uvx mcp-server-fetch`) so the agent can check facts on the web.

### Use it (other developers)

The agent, hook and MCP config are committed to the repository, so cloning it is enough. There is nothing to publish.

1. Install [Kiro CLI](https://kiro.dev/docs/cli/). On Windows, run `irm 'https://cli.kiro.dev/install.ps1' | iex` in PowerShell.
2. Install [`uv`](https://docs.astral.sh/uv/getting-started/installation/) so `uvx` can start the fetch server.
3. Install the test dependencies with `npm install`.
4. From the repository root, start the agent:

   ```bash
   kiro-cli chat --agent museum-curator
   ```

   Inside an existing chat, `/agent swap museum-curator` switches to it.
5. Sign in when the browser prompt opens on first run.

Example request: "Rewrite `content/default-exhibition.json` using the images in `assets/images/art/`, write new plaques and puzzles, then run `node --test`."

To fetch different paintings, run `node scripts/fetch-artworks.mjs lantern fog` with your own search terms (needs Node 18 or later and network access). Paste the printed JSON into the chat for the curator to build from. Do not save it as a file under `content/`, because the validation hook and tests treat every `content/*.json` as an exhibition.

The Kiro IDE may not list custom agents from `.kiro/agents/`. If it doesn't, use the CLI.

## Teacher Room Generator

A teacher can generate a new room from a theme. They open `teacher.html`, enter a Theme_Prompt and the teacher passphrase, and submit. A Netlify Function (the Generation_Gateway) checks the passphrase and dispatches a GitHub Actions workflow (the Generation_Workflow). The workflow runs the `museum-curator-generate` Kiro CLI agent non-interactively, validates the result with `node --test`, and publishes `content/generated/<Job_Id>.json`. The Teacher Page polls for status and, once the file is reachable, links to `play.html?exhibition=content/generated/<Job_Id>.json`.

**Scope of the "no backend" exception.** This is the only server-side code in Hexhibit, and it exists for teacher-only generation. The student pages (`index.html`, `play.html`) never call it and work the same if it is missing or down. The gateway stores nothing of its own: job state is read from GitHub Actions runs. There are still no accounts and no analytics.

### Secret_Store entries

| Name | Where | Purpose |
|---|---|---|
| `TEACHER_PASSPHRASE` | Netlify environment variable | The passphrase teachers type. Read by the gateway only. |
| `GITHUB_DISPATCH_TOKEN` | Netlify environment variable | Lets the gateway dispatch the workflow and read its runs. |
| `KIRO_API_KEY` | GitHub Actions repository secret | The Kiro_Credential_Secret. Passed to the one Kiro CLI step only. |

- **Token scope.** Use a fine-grained personal access token limited to the one repository, with the minimum permission: Actions set to read and write (write dispatches the workflow, read lists runs). Grant nothing else.
- **Kiro_Credential_Secret name.** `KIRO_API_KEY` is the default secret name. To use another name, change the single reference `secrets.KIRO_API_KEY` in the "Run museum-curator-generate" step of `.github/workflows/generate-room.yml`.
- Never put these values in client code, the URL or the repository.

### Environment keys the functions read

| Key | Required | Meaning |
|---|---|---|
| `GITHUB_OWNER` and `GITHUB_REPO` | yes, or the next row | Repository that holds the workflow. |
| `GITHUB_REPOSITORY` | alternative | `owner/repo` form, used when `GITHUB_OWNER` and `GITHUB_REPO` are not both set. |
| `GITHUB_REF` | no | Branch the workflow is dispatched on. |
| `HOURLY_CAP` | no | Maximum jobs per rolling hour. See Hourly_Cap below. |
| `PUBLIC_SITE_URL` | recommended | Deployed site URL. Used for the origin check and to confirm a published file is reachable. |

If `PUBLIC_SITE_URL` is not set, the functions fall back to Netlify's `URL`. `DEPLOY_PRIME_URL` and `DEPLOY_URL` are ignored on purpose, because branch and deploy-preview hosts can serve content the production site does not.

**`netlify dev` caveat.** Under `netlify dev`, `URL` is a local address, so the reachability check and the origin check run against your local working copy. Set `PUBLIC_SITE_URL` to the real site to test against it.

### Deploy the Netlify functions

1. Connect the repository to Netlify as a static site with no build command. The functions in `netlify/functions/` are picked up by default, and the Teacher Page calls `/.netlify/functions/generate-create` and `/.netlify/functions/generate-status`.
2. In the Netlify site settings, add `TEACHER_PASSPHRASE`, `GITHUB_DISPATCH_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO` and `PUBLIC_SITE_URL`. Add `GITHUB_REF` and `HOURLY_CAP` if you need them.
3. In the GitHub repository, add the `KIRO_API_KEY` Actions secret.
4. Redeploy so the functions see the new variables.

The functions use only the Node.js standard library and `fetch`. There is nothing to install for them.

### Run locally
Test the generator on your machine with the Netlify CLI. It serves the static files and runs the functions together.

1. Install the CLI: `npm install -g netlify-cli`.
2. Copy `.env.example` to `.env` and fill in the values. `.env` is ignored by git.
3. Run `netlify dev` in the repository root.
4. Open `http://localhost:8888/teacher.html`.

A plain static server (`python -m http.server`, `npx serve`) returns 404 for `/.netlify/functions/*`, so the Teacher Page cannot reach the gateway there. Use `netlify dev`.

Notes:
- **Picking `TEACHER_PASSPHRASE`.** You choose it. Use a long random string (for example 24 or more random characters from a password manager). Share it with teachers out of band, not in the repository or a chat log. To rotate it, change the environment value and restart `netlify dev` (or redeploy on Netlify).
- **Dispatch needs real setup.** Creating a job calls GitHub, so `GITHUB_DISPATCH_TOKEN` must be a real token, and `generate-room.yml` must already be pushed to the repository and branch you point at. Without a token the create call returns 502.
- **The room lands in the repository.** The workflow commits the generated file (or opens a pull request, see Run and monitor) to the repository. Pull that branch locally to play the room, then open `play.html?exhibition=content/generated/<Job_Id>.json`.
- **Quick check without GitHub.** Submit the form with a wrong passphrase. The gateway should answer with a 401 message and make no GitHub call.
### Run and monitor the Generation_Workflow

The gateway starts the workflow for you. To run it by hand, open the Actions tab, choose `generate-room`, and use Run workflow with a `job_id` and `theme_prompt`. Each run is titled `generate-room <Job_Id>`, so you can find a teacher's job in the run list. Open the run to see the step logs. Only one generation runs at a time, and a second one waits in the queue. A run is limited to 15 minutes.

Set these in Settings, Secrets and variables, Actions, Variables:

- `PUBLISH_TARGET_MODE`: `branch` (default) commits the file straight to the target branch. `pull_request` opens a pull request with that one file instead. Any other value fails the publish step and nothing is published.
- `PUBLISH_TARGET_BRANCH`: the branch to commit to, or to open the pull request against. Defaults to the repository default branch.

### Hourly_Cap

The gateway refuses new jobs once the number of runs in the last 60 minutes reaches the cap. The default is 5. Set `HOURLY_CAP` to a whole number from 5 to 10. A missing or out-of-range value uses 5.

### Publishing notes

- The Publish_Target must be the branch your static host deploys from. A file published to any other branch is never served.
- The host must rebuild or serve that branch before the room can be fetched. The Teacher Page shows the play link only after the file is reachable, so there can be a delay after the workflow finishes.
- Pull request mode is a manual publishing flow. The room is not live until someone reviews and merges the pull request and the host deploys it.

### Privacy

The Theme_Prompt is sent to the gateway and then to the Kiro CLI service. Teachers should not enter student names or other personal data. The passphrase field is cleared on submit and is never put in the URL.

### Kiro CLI version

Generation needs Kiro CLI 2.0.0 or later, the version that added headless mode. The required version and flags are kept in `.github/scripts/kiro-run-flags.mjs`. The workflow checks them before the agent runs and stops if any is missing.

## Planned
These ideas are not part of the current version:
- Haunted night variants of the default artworks (the default exhibition now ships real public-domain day images, so After-Hours currently shows those). No AI-generated or commissioned art.
- A "what changed?" puzzle comparing day and haunted images
- Hotspot and UV-lantern puzzles
- Chronological ordering puzzles
- Save-and-resume across browser sessions (today only the per-tab `sessionStorage` lock-in exists)
## Roadmap
The Teacher Room Generator is built (see above). Possible follow-ups: finer-grained failure reasons reported to teachers, and a way to retire old generated rooms. Ideas from earlier plans that are not current scope: classroom use (for example Google Classroom or Canvas links), shareable `#room=` links, an Educator Studio for editing a lesson in the browser, scoring with a results recap, and audio puzzles.
## Built with Kiro

- The `museum-curator` custom agent, the exhibition validation hook and the fetch MCP server turn exhibition writing into a checked workflow. See [Curate with the museum-curator agent](#curate-with-the-museum-curator-agent).
- Steering files in `.kiro/steering/` set the product goals, the tech rules (plain HTML, CSS and ES modules, no framework or build step), the repository structure and the design system. Every change followed them.
- Specs in `.kiro/specs/` hold the requirements, design and task list for the playable loop (`mvp-playable-loop`), the per-game door code (`per-game-door-code`), the two visual architectures (`dual-mode-visual-architecture`) and the landing-page video mute (`landing-page-video-mute`), plus a bugfix spec for a flashlight property-test failure. Work proceeded task by task from the spec, and the tests check the pure logic against its acceptance criteria.
- The `dual-mode-visual-architecture` spec (`.kiro/specs/dual-mode-visual-architecture/`) drove the split into the Daylight gallery and the After-Hours corridor, the flashlight and its keyboard alternative, the `sessionStorage` lock-in, the optional artwork image fields with the credit rule, and the `?mode=afterhours` judge link. Its requirements, design and tasks were implemented task by task, with property-based tests for the pure logic.
- The `teacher-room-generator` spec (`.kiro/specs/teacher-room-generator/`) drove the generator. The GitHub workflow runs the `museum-curator-generate` agent through `kiro-cli chat --no-interactive`, so a room is written with no one at the keyboard. That agent can write only `content/generated/`, and the workflow checks that exactly one file changed and that the tests pass before publishing.

## Credits and outside sources
Students never touch a backend, and Hexhibit loads no third-party scripts. The only outside requests are font stylesheets from Google Fonts (Antonio) and fonts.cdnfonts.com (Phenomena). These are the outside works and services it uses. Per-artwork credit lines are also stored in the exhibition JSON files and shown on each plaque.

### Logo & Branded Assets
- Created by Alissa Troiano, the Developer, using [Canva]()

### Artwork images (public domain)
- **Art Institute of Chicago Open Access (CC0).** *Seduction Scene on a Terrace by Moonlight* (Mughal), *The Girl by the Window* (Edvard Munch), *Pardon in Brittany* (Gaston La Touche), *Self-Portrait* (Walter Shirlaw), *Approaching Storm* (Eugene Boudin), *Fishing Boats with Hucksters Bargaining for Fish* (J. M. W. Turner) and *A Sunday on La Grande Jatte* (Georges Seurat). Fetched with `scripts/fetch-artworks.mjs` from the [AIC API](https://api.artic.edu/docs/). Each work's page is linked in its credit line.
- **Wikimedia Commons (public domain or CC0).**
  - *Mona Lisa* (Leonardo da Vinci), C2RMF scan.
  - *The Starry Night* (Vincent van Gogh, MoMA), Google Art Project.
  - *Self-Portrait, September 1889* (Vincent van Gogh, Musee d'Orsay), Google Art Project.
  - *Girl in White* (Vincent van Gogh), National Gallery of Art, CC0.
  - *Juan Legua* (Juan Gris), The Metropolitan Museum of Art, CC0.
  - *Portrait of the Postman Joseph Roulin* (Vincent van Gogh), Museum of Fine Arts, Boston.
- Earlier versions of the Van Gogh, Gris and Leonardo images came from Canva. They were replaced with the public-domain files above, and the haunted variants made with Canva were removed.

### Landing page
- **Background photo:** a photograph from [Unsplash](https://unsplash.com) (image id `photo-1518998053901-5348d3961a04`, set in `assets/css/landing.css`), used under the [Unsplash License](https://unsplash.com/license). The photographer's name is not recorded in the project yet. Add it here.
- **Intro video** (`assets/videos/hexhibit.mp4`): made by the project author in Canva using a Canva template.

### Fonts
- **Antonio**, loaded from [Google Fonts](https://fonts.google.com/specimen/Antonio) (SIL Open Font License).
- **Phenomena**, loaded from [fonts.cdnfonts.com](https://www.cdnfonts.com/phenomena.font).

### Research cited
- Smith, J. K., & Smith, L. F. (2001). Spending time on art. *Empirical Studies of the Arts*, 19(2). Metropolitan Museum of Art study: mean 27.2 seconds, median 17 seconds.
- Smith, L. F., Smith, J. K., & Tinio, P. P. L. (2017). Time spent viewing art and reading labels. *Psychology of Aesthetics, Creativity, and the Arts*, 11(1). Art Institute of Chicago study: median 21 seconds.

### Tools
- [fast-check](https://github.com/dubzzz/fast-check) (MIT), a dev-only dependency for property-based tests.
- Built with Kiro (see above). Any AI-assisted editing of artwork or text is disclosed in the relevant credit line.

### Testing & Validation
- [W3C Validator](https://validator.w3.org) was used to validate each page of HTML

## References

Smith, L. F., Smith, J. K., & Tinio, P. P. L. (2017). Time spent viewing art and reading labels. Psychology of Aesthetics, Creativity, and the Arts, 11(1), 77–85. https://doi.org/10.1037/aca0000049
Cited by: 270

## License

Released under the [GNU License](LICENSE).
