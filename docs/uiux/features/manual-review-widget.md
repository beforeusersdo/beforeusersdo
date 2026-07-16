# Manual Review Widget

## User Job

A trusted tester needs to review a preview app in context, record a useful finding quickly, and continue testing without switching to a separate reporting tool.

## Product Archetype

Embeddable annotation and QA overlay, following the interaction grammar of focused feedback tools: a movable launcher, compact task panel, in-page evidence capture, and explicit save state.

## Primary Action

Save feedback for the current review item.

## Primary Risk

The widget can cover or interfere with the app being reviewed. It must remain closable, movable on desktop, bounded on mobile, isolated in a shadow root, and inactive outside its visible controls.

## Information Budget

The default view shows:

- one current item and its instructions
- one result choice
- one notes field
- one primary save action
- current progress and captured-signal count

Expected behavior, item selection, and evidence tools remain secondary.

## Modes

- Freestyle: one open review item; item picker is hidden.
- Checklist: item picker, progress, previous/next navigation, and per-item outcomes.

## States

- Loading: widget shell is available while session state loads.
- Ready: no item has been reviewed.
- In progress: at least one item is reviewed and at least one is pending.
- Complete: every item has a non-pending state.
- Saving: primary action is disabled and labeled `Saving...`.
- Error: launcher status turns red and a concise toast explains the failure.
- Pin mode: panel closes, the page becomes the comment target, then the panel returns.
- Recording: the Record control becomes Stop and uses the browser's native sharing indicator.

## Responsive Contract

Desktop uses a 390px panel anchored above the launcher and allows header dragging. Below 520px, the panel uses the viewport width minus 16px, status choices wrap to three columns, evidence tools use two columns, and dragging is disabled.

## Privacy Contract

The widget captures failed request metadata, console warnings/errors, page errors, page visits, viewport, and explicit evidence. It does not capture cookies, storage, successful traffic, or request/response bodies. Native browser permission UI controls screenshots and recordings.

## Commercial Boundary

All manual interaction and local evidence behavior belongs in open source. AI execution, human reviewer fulfillment, hosted collaboration, scheduling, and managed retention belong to BeforeUsersDo Cloud.
