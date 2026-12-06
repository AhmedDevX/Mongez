// This app is fully on-device by design: it also ships as a standalone
// Android APK with no server behind it, so every tool (converter,
// summarizer, study organizer, media tools) runs client-side in the
// browser/WebView and study data persists in localStorage. There are no
// server actions; the module stays as an empty Actions map so the client
// type import in client/src/api.ts keeps resolving.

import type { ActionsModule } from "@hatch/space-sdk";

export const Actions = {} satisfies ActionsModule;
