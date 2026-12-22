/**
 * Starts the app with its own "Shadows: Off" setting. The build computers draw without a graphics
 * chip, where shadows take most of the time. app.spec.ts and stress.spec.ts keep shadows on.
 */
export const shadowsOff = {
  cookies: [],
  origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'ec-settings', value: '{"shadows":false}' }] }],
};
