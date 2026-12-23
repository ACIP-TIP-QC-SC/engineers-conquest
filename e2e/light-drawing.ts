/**
 * Starts the app with its own "Shadows: Off", "Unit detail: Simple" and battery saver (30 fps) settings. The build
 * computers draw without a graphics chip, and drawing takes most of the time there. app.spec.ts and
 * stress.spec.ts keep shadows and 60 fps.
 */
export const lightDrawing = {
  cookies: [],
  origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'ec-settings', value: '{"shadows":false,"detail":false,"fps30":true}' }] }],
};
