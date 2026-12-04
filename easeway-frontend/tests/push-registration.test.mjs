import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, beforeEach, test } from 'node:test';

const service = new URL('../src/services/push-registration.ts', import.meta.url).href;
const stubs = {
  'expo': 'export const isRunningInExpoGo = () => globalThis.pushTest.expoGo',
  'expo-constants': 'export default globalThis.pushTest.constants',
  'expo-device': 'export let isDevice = true; export const setDevice = value => { isDevice = value }',
  'react-native': 'export const Platform = globalThis.pushTest.platform',
  'expo-notifications': `
    export const AndroidImportance = { HIGH: 4 };
    export const setNotificationChannelAsync = async () => globalThis.pushTest.calls.push('channel');
    export const getPermissionsAsync = async () => ({ granted: false, canAskAgain: true });
    export const requestPermissionsAsync = async () => {
      globalThis.pushTest.calls.push('permission');
      return { granted: globalThis.pushTest.allowed };
    };
    export const getExpoPushTokenAsync = async ({ projectId }) => {
      globalThis.pushTest.calls.push(projectId);
      return { data: 'device-token' };
    };`,
  '../lib/supabase': `export const supabase = {auth: {getSession: async () => ({
    data: {session: {user: {id: globalThis.pushTest.user}, access_token: 'session-token'}}
  })}}`,
  './api': 'export const apiRequest = async (path, options) => globalThis.pushTest.requests.push({path, options})',
};
globalThis.pushTest = { constants: { easConfig: { projectId: 'project-id' } }, platform: {} };
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (ctx.parentURL === service && Object.hasOwn(stubs, id)) return {url: 'test:' + id, shortCircuit: true};
    return next(id, ctx);
  },
  load(url, ctx, next) {
    if (url.startsWith('test:')) return {format: 'module', source: stubs[url.slice(5)], shortCircuit: true};
    return next(url, ctx);
  },
});
const { registerPushDevice } = await import(service);
const { setDevice } = await import('test:expo-device');
const state = globalThis.pushTest;
beforeEach(() => {
  Object.assign(state, {calls: [], requests: [], allowed: true, user: 'demo'});
  state.platform.OS = 'ios';
  state.expoGo = false;
  setDevice(true);
});
after(() => { hooks.deregister(); delete globalThis.pushTest; });

test('Android emulator creates the channel first and registers the Expo token for the signed-in session', async () => {
  setDevice(false);
  state.platform.OS = 'android';
  const signal = new AbortController().signal;
  await registerPushDevice('demo', signal);
  assert.deepEqual(state.calls, ['channel', 'permission', 'project-id']);
  assert.deepEqual(state.requests, [{path: '/devices/push-token', options: {
    method: 'POST', accessToken: 'session-token', body: {token: 'device-token'}, signal,
  }}]);
});
test('iPhone permission denial finishes without acquiring or submitting a token', async () => {
  state.allowed = false;
  await registerPushDevice('demo', new AbortController().signal);
  assert.deepEqual(state.calls, ['permission']);
  assert.deepEqual(state.requests, []);
});
test('iOS simulator retains the physical-device guard', async () => {
  setDevice(false);
  await registerPushDevice('demo', new AbortController().signal);
  assert.deepEqual(state.calls, []);
  assert.deepEqual(state.requests, []);
});
test('a different current session cannot register for the previous account', async () => {
  state.user = 'another-user';
  await registerPushDevice('demo', new AbortController().signal);
  assert.deepEqual(state.calls, ['permission', 'project-id']);
  assert.deepEqual(state.requests, []);
});
test('Expo Go skips native registration', async () => {
  state.expoGo = true;
  state.platform.OS = 'android';
  setDevice(false);
  await registerPushDevice('demo', new AbortController().signal);
  assert.deepEqual(state.calls, []);
  assert.deepEqual(state.requests, []);
});
