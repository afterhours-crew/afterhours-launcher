// The highlight, as on the console: one item is always highlighted; the
// arrow keys (directional buttons) move it to the nearest item that way;
// Enter or Space (Cross) selects it; Escape or Backspace (Circle) goes back.
// An overlay opens a scope that keeps the highlight inside it until it
// closes, then the highlight returns to the item that opened it.
//
// Items are elements with `data-nav`. A scope is an element using the
// `navScope` action; it owns the items inside it that are not inside a
// nested scope. A group (`data-nav-group`, such as a category column)
// remembers its place: moving into it lands on its current item
// (`aria-current` or `aria-checked`), else the one last highlighted there,
// as the console returns to the open category. Left and right never leave a
// `data-nav-row` group (a rail of portraits) or a `data-nav-bar` one: their
// ends are the end. Down
// from a `data-nav-bar` group (a page's tabs and the icons at its right)
// reaches the page under it, and up from the page reaches the bar, even when
// nothing is lined up that way.
//
// Items of the row above every screen (`data-nav-top`, the top row's icons)
// belong to no scope. Up from a screen's top edge reaches them, left and
// right walk them, and Down or Circle goes back to where the highlight was,
// as the console's top row is reached from its home. An overlay keeps the
// highlight to itself: the top row is not reached from one.

import { reducedMotion } from "$lib/state/motion";
import { ARROWS, nearest, scrollTarget } from "./nav";
import { play } from "./sound";

interface Scope {
  root: HTMLElement;
  onBack?: (() => void) | undefined;
  restore: HTMLElement | null;
}

const scopes: Scope[] = [];
let installed = false;
let last: HTMLElement | null = null;
/** The group the highlight was last in, kept for when its item goes away. */
let lastGroup: Element | null = null;
/** Where the highlighted item sat, to land nearest to it. */
let lastY = 0;
const remembered = new WeakMap<Element, HTMLElement>();

function top(): Scope | undefined {
  return scopes[scopes.length - 1];
}

/** Where the highlight was before it went up to the top row. */
let below: HTMLElement | null = null;

function topItems(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("[data-nav-top]")].filter(
    (el) => !(el as HTMLButtonElement).disabled && visible(el),
  );
}

/**
 * Move the highlight up to the top row, to the item nearest above `from`;
 * `false` when the row has none. A screen that moves its own highlight (the
 * home's row of tiles) calls this for Up.
 */
export function toTop(from: HTMLElement | null | undefined): boolean {
  const tops = topItems();
  if (tops.length === 0) return false;
  install();
  const at = from?.getBoundingClientRect();
  const middle = at ? at.left + at.width / 2 : window.innerWidth / 2;
  const centre = (el: HTMLElement) => {
    const box = el.getBoundingClientRect();
    return box.left + box.width / 2;
  };
  const target = tops.reduce((best, el) =>
    Math.abs(centre(el) - middle) < Math.abs(centre(best) - middle) ? el : best,
  );
  below = from ?? null;
  target.focus({ preventScroll: true });
  play("move");
  return true;
}

/** Back down from the top row to where the highlight was, else the screen's first item. */
function fromTop(): void {
  const back = below;
  below = null;
  const scope = top();
  if (back?.isConnected && visible(back) && (!scope || scope.root.contains(back))) {
    back.focus({ preventScroll: true });
  } else if (scope) {
    highlight(first(scope));
  } else {
    // A screen with no scope moves its own highlight: it hears this.
    window.dispatchEvent(new CustomEvent("console-from-top"));
  }
  play("move");
}

/** The keys while the highlight is on the top row. */
function topKeys(event: KeyboardEvent, active: HTMLElement): void {
  const dir = ARROWS[event.key];
  if (dir === "down" || event.key === "Escape" || event.key === "Backspace") {
    event.preventDefault();
    fromTop();
  } else if (dir === "left" || dir === "right") {
    event.preventDefault();
    const tops = topItems();
    const next = tops[tops.indexOf(active) + (dir === "left" ? -1 : 1)];
    if (next) {
      next.focus({ preventScroll: true });
      play("move");
    } else {
      play("edge");
      nudge(active, dir);
    }
  } else if (dir === "up") {
    event.preventDefault();
    play("edge");
    nudge(active, dir);
  }
}

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

/** The items the highlight may move between now. */
export function items(): HTMLElement[] {
  const scope = top();
  if (!scope) return [];
  return [...scope.root.querySelectorAll<HTMLElement>("[data-nav]")].filter(
    (el) =>
      el.closest("[data-nav-scope]") === scope.root &&
      !(el as HTMLButtonElement).disabled &&
      el.getAttribute("aria-disabled") !== "true" &&
      visible(el),
  );
}

/**
 * Where each box is already scrolling to, so a press that comes while a
 * smooth scroll is still moving builds on where it is going, not on where
 * it happens to be.
 */
const heading = new WeakMap<HTMLElement, { top: number; left: number; until: number }>();

/**
 * Scrolls the boxes an item sits in so it sits comfortably (nav.ts,
 * scrollTarget): with room past it, so the next item is in sight and the
 * end of a list shows as its end; the first item scrolls to the very start
 * and the last to the very end. Unlike `scrollIntoView` it moves only boxes
 * that scroll (overflow auto or scroll), never the window or a clipped page
 * around them. A box keeps at least 8 px between the item and its edges, or
 * `data-reveal-margin` px (one that fades its edges keeps the item clear of
 * the fade). Smooth unless the person asked for less motion.
 */
function reveal(el: HTMLElement, smooth: boolean): void {
  const peers = items().filter((other) => other !== el);
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    const style = getComputedStyle(box);
    const downward = /(auto|scroll)/.test(style.overflowY) && box.scrollHeight > box.clientHeight;
    const sideways = /(auto|scroll)/.test(style.overflowX) && box.scrollWidth > box.clientWidth;
    if (!downward && !sideways) continue;
    const margin = Number(box.dataset.revealMargin ?? 8) || 8;
    const outer = box.getBoundingClientRect();
    const inner = el.getBoundingClientRect();
    // Rectangles are on screen, scrolling is in the box's own pixels (the
    // window is zoomed to fit).
    const scale = outer.height > 0 ? box.offsetHeight / outer.height : 1;
    const inBox = peers
      .filter((other) => box!.contains(other))
      .map((o) => o.getBoundingClientRect());
    const going = heading.get(box);
    const fresh = going && going.until > performance.now() ? going : null;
    let top = box.scrollTop;
    let left = box.scrollLeft;
    if (downward) {
      top = scrollTarget({
        itemStart: (inner.top - outer.top) * scale + box.scrollTop,
        itemSize: inner.height * scale,
        view: box.clientHeight,
        content: box.scrollHeight,
        scroll: fresh?.top ?? box.scrollTop,
        first: !inBox.some((r) => r.top < inner.top - 1),
        last: !inBox.some((r) => r.bottom > inner.bottom + 1),
        margin,
      });
    }
    if (sideways) {
      left = scrollTarget({
        itemStart: (inner.left - outer.left) * scale + box.scrollLeft,
        itemSize: inner.width * scale,
        view: box.clientWidth,
        content: box.scrollWidth,
        scroll: fresh?.left ?? box.scrollLeft,
        first: !inBox.some((r) => r.left < inner.left - 1),
        last: !inBox.some((r) => r.right > inner.right + 1),
        margin,
      });
    }
    if (Math.abs(top - box.scrollTop) < 0.5 && Math.abs(left - box.scrollLeft) < 0.5) continue;
    const motion = smooth && !reducedMotion();
    heading.set(box, { top, left, until: performance.now() + (motion ? 600 : 0) });
    box.scrollTo({ top, left, behavior: motion ? "smooth" : "auto" });
  }
}

/** The box that scrolls an item's page: its nearest scrolling ancestor. */
export function scroller(from: Element | null): HTMLElement | null {
  for (
    let box = from?.parentElement ?? null;
    box && box !== document.body;
    box = box.parentElement
  ) {
    const style = getComputedStyle(box);
    if (/(auto|scroll)/.test(style.overflowY) && box.scrollHeight > box.clientHeight + 1)
      return box;
  }
  return null;
}

/**
 * Highlight `el`: moves keyboard focus and scrolls it comfortably into view
 * (reveal). The keys and a controller move it smoothly (`smooth`); a page
 * opening or the highlight coming back puts it in place at once. The mouse
 * never comes here: hovering or clicking only focuses, nothing scrolls.
 */
export function highlight(el: HTMLElement | null | undefined, smooth = false): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  reveal(el, smooth);
  // A row that folds open its description grows after arriving: keep all
  // of it in view once it has.
  setTimeout(() => {
    if (document.activeElement === el) reveal(el, true);
  }, 260);
  last = el;
  const group = el.closest("[data-nav-group]");
  if (group) remembered.set(group, el);
}

/** Where the highlight lands when it moves into `target`'s group from outside. */
function landing(target: HTMLElement, from: HTMLElement, all: HTMLElement[]): HTMLElement {
  const group = target.closest("[data-nav-group]");
  if (!group || group === from.closest("[data-nav-group]")) return target;
  // Coming from a list inside this one (a page's tab row): go where the
  // arrow points, not back to the page's top, which is that list itself.
  if (group.contains(from)) return target;
  const inGroup = all.filter((el) => group.contains(el));
  const current = inGroup.find(
    (el) =>
      el.getAttribute("aria-current") === "page" || el.getAttribute("aria-checked") === "true",
  );
  const before = remembered.get(group);
  if (group.hasAttribute("data-nav-current") && current) return current;
  if (before && inGroup.includes(before)) return before;
  // A page entered for the first time starts at its top.
  if (group.hasAttribute("data-nav-first")) return inGroup[0] ?? target;
  return target;
}

function first(scope: Scope): HTMLElement | undefined {
  const all = items();
  return (
    all.find((el) => el.hasAttribute("data-nav-default")) ??
    all.find((el) => el.getAttribute("aria-checked") === "true") ??
    all[0]
  );
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/**
 * Where an arrow goes from `active`. Up and down stay in the item's own
 * list (its data-nav-group, lists inside it included) while it has an item
 * that way, however far down it is; past the end they only reach items
 * lined up above or below, so a list never spills into the menu beside it. Left and right go to
 * whatever is nearest that way.
 */
function step(
  active: HTMLElement,
  from: DOMRect,
  others: HTMLElement[],
  dir: "up" | "down" | "left" | "right",
): HTMLElement | undefined {
  // Up and down measure by the whole row an item sits in: a text field's
  // box at the right of its row still counts as the row, under the items
  // above it and over the button below it.
  const span = (el: HTMLElement) => (el.closest(".ps-row") ?? el).getBoundingClientRect();
  const vertical = dir === "up" || dir === "down";
  const box = (el: HTMLElement) => (vertical ? span(el) : el.getBoundingClientRect());
  const mine = vertical ? span(active) : from;
  const pick = (pool: HTMLElement[]) => {
    const i = nearest(mine, pool.map(box), dir);
    return i >= 0 ? pool[i] : undefined;
  };
  if (!vertical) {
    const row = active.closest("[data-nav-row], [data-nav-bar]");
    return pick(row ? others.filter((el) => row.contains(el)) : others);
  }
  // An item in no list has no list of its own to stay in. A list inside
  // this one (a row of colour choices, a grid on a page) is part of it, so
  // up and down reach it rather than skipping it; lists beside this one (a
  // side menu) are not.
  const group = active.closest("[data-nav-group]");
  if (group) {
    const own = pick(others.filter((el) => group.contains(el)));
    if (own) return own;
  }
  const lined = pick(
    others.filter((el) => {
      const b = span(el);
      return b.right > mine.left && b.left < mine.right;
    }),
  );
  if (lined) return lined;
  const bar = active.closest("[data-nav-bar]");
  if (dir === "down") return bar ? pick(others.filter((el) => !bar.contains(el))) : undefined;
  return bar ? undefined : pick(others.filter((el) => el.closest("[data-nav-bar]")));
}

function keydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.hasAttribute("data-nav-top")) {
    topKeys(event, focused);
    return;
  }
  const scope = top();
  if (!scope) return;
  const dir = ARROWS[event.key];
  if (dir) {
    // In a one-line text field left and right move the caret; up and down
    // still move the highlight, as they do from any other row.
    const field = event.target as HTMLElement | null;
    const oneLine = field?.tagName === "INPUT";
    if (typing(event.target) && !(oneLine && (dir === "up" || dir === "down"))) return;
    event.preventDefault();
    const all = items();
    const active = document.activeElement as HTMLElement | null;
    if (!active || !all.includes(active)) {
      highlight(first(scope));
      return;
    }
    const others = all.filter((el) => el !== active);
    const from = active.getBoundingClientRect();
    const target = step(active, from, others, dir);
    if (target) {
      highlight(landing(target, active, all), true);
      play("move");
    } else if (dir === "up" && !scope.root.closest(".ps-layer") && toTop(active)) {
      // Above a screen's top edge is the top row; an overlay has none.
    } else {
      // Nothing that way: a dull knock, and the highlight nudges.
      play("edge");
      nudge(active, dir);
    }
    return;
  }
  // Backspace is Circle except while text is being typed: in a field, or
  // anywhere in an open text panel (the on-screen keyboard or its plain
  // field), where it only ever deletes.
  const texting =
    typing(event.target) || !!scope.root.querySelector("input, textarea, [data-text-panel]");
  if (event.key === "Escape" || (event.key === "Backspace" && !texting)) {
    if (scope.onBack) {
      event.preventDefault();
      play("back");
      scope.onBack();
    }
    return;
  }
  if (typing(event.target)) return;
  const name = { o: "options", t: "triangle" }[event.key.toLowerCase()];
  if (name) window.dispatchEvent(new CustomEvent(`console-${name}`));
}

/** A short shove of the highlighted item toward where nothing is. */
function nudge(el: HTMLElement, dir: string) {
  const d = { up: [0, -4], down: [0, 4], left: [-4, 0], right: [4, 0] }[dir] ?? [0, 0];
  el.animate(
    [
      { transform: "translate(0, 0)" },
      { transform: `translate(${d[0]}px, ${d[1]}px)` },
      { transform: "translate(0, 0)" },
    ],
    { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  );
}

/** Selecting an item plays the select sound; nothing presses in. */
function pressed(event: MouseEvent) {
  const el = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-nav]");
  if (!el || !items().includes(el)) return;
  if (!el.hasAttribute("data-nav-quiet")) play("select");
}

function focusin(event: FocusEvent) {
  const el = event.target as HTMLElement | null;
  // A click focuses an item too: it counts as where the highlight is.
  if (!el?.hasAttribute?.("data-nav")) return;
  last = el;
  lastGroup = el.closest("[data-nav-group]");
  const box = el.getBoundingClientRect();
  lastY = box.top + box.height / 2;
}

// The highlight never disappears: a click on empty space puts it back. When
// the highlighted item itself went away (a list that became a details page,
// a button that is done), the highlight stays in the same group, so it never
// jumps to a menu whose items open when highlighted.
function focusout() {
  requestAnimationFrame(() => {
    const scope = top();
    if (!scope) return;
    const active = document.activeElement;
    if (active && active !== document.body && scope.root.contains(active)) return;
    // The top row is outside every scope: the highlight may rest there.
    if (active?.hasAttribute("data-nav-top")) return;
    if (last && scope.root.contains(last) && last.isConnected) {
      highlight(last);
      return;
    }
    const group = lastGroup;
    const inGroup =
      group && group.isConnected && scope.root.contains(group)
        ? items().filter((el) => group.contains(el))
        : [];
    const distance = (el: HTMLElement) => {
      const box = el.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - lastY);
    };
    const near = inGroup.sort((a, b) => distance(a) - distance(b))[0];
    highlight(near ?? first(scope));
  });
}

// Moving the mouse moves the highlight, as the cursor does in the console's
// browser. Only real movement counts: a page that changes under a resting
// pointer leaves the highlight where the keys put it.
function pointermove(event: PointerEvent) {
  if (event.pointerType !== "mouse" || (event.movementX === 0 && event.movementY === 0)) return;
  const el = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-nav]");
  // Display-only fields take the highlight from the keys and a controller,
  // not from the pointer passing over them.
  if (el?.hasAttribute("data-nav-passive")) return;
  if (el && items().includes(el) && document.activeElement !== el) {
    el.focus({ preventScroll: true });
    last = el;
  }
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", keydown);
  window.addEventListener("focusout", focusout);
  window.addEventListener("focusin", focusin);
  window.addEventListener("pointermove", pointermove);
  window.addEventListener("click", pressed, true);
}

/**
 * Svelte action: the element becomes the scope the highlight stays in until
 * it goes away. `onBack` runs on Circle (Escape or Backspace).
 */
export interface ScopeOptions {
  onBack?: () => void;
  /** Where the highlight goes when the scope closes, if not to its opener
   * (the home's hub: the row's selected tile, which may have changed). */
  returnTo?: () => HTMLElement | null | undefined;
}

export function navScope(node: HTMLElement, options: ScopeOptions = {}) {
  install();
  node.setAttribute("data-nav-scope", "");
  if (scopes.length > 0) play("open");
  const scope: Scope = {
    root: node,
    onBack: options.onBack,
    restore: document.activeElement as HTMLElement | null,
  };
  scopes.push(scope);
  requestAnimationFrame(() => {
    if (top() === scope) highlight(first(scope));
  });
  return {
    update(next: ScopeOptions = {}) {
      scope.onBack = next.onBack;
      options = next;
    },
    destroy() {
      const i = scopes.indexOf(scope);
      if (i >= 0) scopes.splice(i, 1);
      const back = options.returnTo?.() ?? scope.restore;
      if (back && back.isConnected) requestAnimationFrame(() => highlight(back));
    },
  };
}
