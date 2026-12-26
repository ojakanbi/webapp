# Architecture

```
app.py                     what Gunicorn imports
content/                   what the site says (TOML, Markdown)
command_center/
  __init__.py              application factory, security headers
  config.py                settings from the environment
  content.py, journal.py   load and check content at startup
  routes.py                pages, /healthz, /api/metrics
  assets.py                versioned static files
  metrics.py               optional readings from /proc
  templates/               Jinja2 pages; partials/macros.html has shared pieces
  static/js/               one module per interactive piece
tests/
```

## Decisions worth understanding

**A stable entry point in front of a factory.** `app.py` still exposes `app`, because the systemd service refers to it by name. That name is an interface: everything behind it can change without touching production. Behind it, `create_app()` builds the application from settings, so a test can create one with metrics on and another with them off.

**Fail at startup, not in front of a visitor.** Content is read and checked once, when the app starts. A typo prevents a restart from succeeding, which you notice immediately. Read per request, the same typo would be a broken page that a visitor finds first. The cost is that content changes need a restart.

**Content is data.** Adding a job or a project shouldn't risk breaking code. The timeline, the project pages, the terminal and the lab diagram all read the same files, so they can't disagree.

**The version is part of the asset path.** `/assets/<hash>/js/home.js` can be cached for a year because any change to a file changes the hash. Putting it in the path, rather than in `?v=`, means that modules importing `./axon.js` get the right version too. In practice the Pi and the tunnel rarely serve the same file twice to one visitor.

**The visitor's device does the drawing.** The Pi sends HTML and small files. The board, lab and cloth are drawn with the browser's canvas, and frames stop when nothing moves or the canvas is off screen.

**The terminal has no server side.** Its commands are functions in `terminal.js` that read a block of public JSON. There is no endpoint that accepts a command, so there is nothing to secure. Output is inserted as text, never HTML.

**Metrics are off, narrow and honest.** With `METRICS_ENABLED` unset the endpoint returns 404. Turned on, it returns three percentages and whole hours of uptime, sampled at most every five seconds per worker however many people ask. If a reading fails the page hides it instead of showing old or invented numbers.

## The renderer

`axon.js` is an axonometric renderer: 3D without perspective. Without perspective every flat face maps to the screen by an affine transform, which the canvas supports natively, so labels and traces are drawn directly on a face in millimetres. `pi.js` describes the board, and both the hero and the lab use it.

Drawing order matters because there is no depth buffer. `sortBoxes` compares each pair of boxes: if a line separates them from above, the one on the viewer's side is drawn later.

## Accessibility

The canvases are illustrations and are hidden from assistive technology. The real controls are ordinary links and buttons. With reduced motion turned on, idle animation stops. In the terminal, Tab is only captured when there is something to complete, so keyboard users can always leave.

## Extending it

- **A new lab layer:** add a `[[layer]]` to `content/lab.toml`. For a new drawing, add a function to `SHAPES` in `lab.js`.
- **A new terminal command:** add an entry to `commands` in `terminal.js`. Help and completion pick it up.
- **A new board destination:** add to `parts` in `home.html`, using a part listed in `ANCHORS` in `pi.js`.
