const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function createMessaging(apnsToken) {
	const source = fs.readFileSync(require.resolve('./index.ios.ts'), 'utf8');
	const compiled = ts.transpileModule(source, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
		},
	}).outputText;

	let nativeGetTokenCalls = 0;
	const nativeMessaging = {
		APNSToken: apnsToken,
		tokenWithCompletion(callback) {
			nativeGetTokenCalls++;
			callback('fcm-token', null);
		},
	};
	const module = { exports: {} };
	const context = {
		module,
		exports: module.exports,
		require(id) {
			if (id === '@nativescript/firebase-core') {
				return {
					firebase: () => ({}),
					FirebaseApp: class {},
					FirebaseError: { fromNative: (error) => error },
				};
			}
			if (id === '@nativescript/firebase-messaging-core') {
				return {
					MessagingCore: { getInstance: () => ({}) },
					AuthorizationStatus: {},
				};
			}
			throw new Error(`Unexpected import: ${id}`);
		},
		FIRApp: {},
		FIRMessaging: { messaging: () => nativeMessaging },
		NSCFirebaseMessagingCore: {},
		TNSFirebaseCore: { isSimulator: () => true },
		UIApplication: { sharedApplication: { registeredForRemoteNotifications: false } },
	};

	vm.runInNewContext(compiled, context, { filename: 'index.ios.ts' });

	return {
		messaging: new module.exports.Messaging(),
		getNativeGetTokenCalls: () => nativeGetTokenCalls,
	};
}

test('does not ask Firebase for an FCM token before an APNS token exists', async () => {
	const fixture = createMessaging(null);

	assert.equal(await fixture.messaging.getToken(), null);
	assert.equal(fixture.getNativeGetTokenCalls(), 0);
});

test('asks Firebase for an FCM token once an APNS token exists', async () => {
	const fixture = createMessaging({ bytes: 'apns-token' });

	assert.equal(await fixture.messaging.getToken(), 'fcm-token');
	assert.equal(fixture.getNativeGetTokenCalls(), 1);
});
