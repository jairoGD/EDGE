# UI Selector

The **UI Selector** is a visual cursor for navigating a group of GUI widgets with
Game Controller Input Mappings. It moves between the direct children of a widget
you choose, such as the buttons in a Grid Layout. The selected child receives
mouse-like hover and Confirm interaction. The selector itself does not block the
real mouse.

## Set Up a Menu

1. Add the buttons or other interactive widgets as **direct children** of a
   Panel or Grid Layout. Keep the UI Selector outside that group, as a sibling.
2. In **Game Controller > Input Mappings**, create Actions for the directions
   you want and for Confirm. Bind keys, gamepad buttons, or mouse wheel up/down
   with **+ Add Binding (Capture)**. For analog movement, create horizontal and
   vertical Axes instead.
3. Add **UI Selector** from **Add Widget > Game Input** in the GUI Editor.
4. In its **UI Selector** Inspector tab, set **Children Of** to the Panel or Grid
   Layout. Choose your direction Actions or Axes and the Confirm Action.
5. Test in Play mode. The selector starts at the first eligible child and moves
   to the others when you use the mapped controls.

The target and selector must belong to the same interface. The target's
grandchildren are not selected; place selectable widgets directly inside the
target.

## Inspector Settings

| Setting | Meaning |
| --- | --- |
| Children Of | Widget whose direct children can be selected. |
| Up, Down, Left, Right | Game Controller Actions that move to the nearest child in that direction. Leave unused directions at **None**. |
| Horizontal Axis, Vertical Axis | Optional analog inputs for navigation. Holding an axis repeats movement after a short delay. |
| Confirm | Game Controller Action that acts like the left mouse button on the selected child. |
| Move Speed | How quickly the selector follows a new child. `0` moves instantly. |

The **General** tab controls size, position, **Visible**, **Enabled**, and
**Dim When Disabled**. The **Appearance** tab has a Texture picker, Background,
Border, Border Width, and Radius. A chosen texture fills the selector's
rectangle. Use the border and background for a simple outline, or choose a
texture for a custom cursor.

## Selection and Mouse Behavior

Only rendered, visible, enabled, pointer-interactive direct children are
eligible. A child with **Xray** enabled is not eligible because it does not
receive pointer interaction. If the target has no eligible children, the
enabled selector has nothing to follow and is hidden until one becomes
available.

Navigation uses the children's positions on screen, so it also works when the
target is nested inside another widget. Selecting a child in a scrollable
container scrolls it into view. Moving the real mouse over an eligible child
also moves the selector to that child. The real mouse remains usable.

The selected child receives hover just as it would under the mouse, including
button hover appearance and `over` polling. Holding **Confirm** sends a left
mouse press; releasing it sends a release and click. Each widget handles those
events in its usual way: for example, a Button stays pressed during the hold,
while a Switch activates on press. If selection changes while Confirm is held,
the old press is cancelled and a new press requires releasing and pressing
Confirm again. The selector sends these interactions only to eligible children
of **Children Of**.

Turning **Enabled** off stops navigation, hover, and Confirm interaction but
leaves the selector visible. **Visible** hides it. **Dim When Disabled** decides
whether a disabled selector darkens; turn it off to keep the same appearance.

## If It Does Not Move

- Check that **Children Of** points to a widget in the same interface and that
  its selectable widgets are direct children.
- Check that the children are visible, enabled, and pointer-interactive.
- Check that the chosen Action or Axis exists in **Game Controller > Input
  Mappings** and that the selector itself is enabled.

## See Also

- [GUI Editor Overview](/editor/gui-editor-overview)
- [GUI Components and States](/editor/gui-components-and-states)
- [Input Mappings](/editor/overview#input-mappings)
