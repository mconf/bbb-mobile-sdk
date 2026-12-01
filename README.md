#  bbb-mobile-sdk

## Code dependencies

### Versions
    $ node -v
    v24

    $ npm -v
    v11.19

    $ expo -V
    52.x.x

    ## For Android only:
    $ java -version 
    openjdk 17.0.0.1 2024-07-02
    OpenJDK Runtime Environment (build 17.0.0.1+2-3)
    OpenJDK 64-Bit Server VM (build 17.0.0.1+2-3, mixed mode, sharing)

### Extra
    Run on android:
        Install Android Studio and setup a device with google play store
        Device info in android studio:
            Device: any device that has the play store icon
            APIs: 35, 34...24 (the higher the better)
            Android: 15, 14... (the higher the better)
    Run on iOS:
        Install XCode (ios only)
        Required Xcode version: 16.2
        You can check available versions here: https://xcodereleases.com/

    Install eas-cli globally (with npm) to build
        You can install with `npx expo`

### To install the dependencies, run:

    $ npm install

## Embedding the SDK in an app

The SDK lists the plugin contract, `@mconf/bbb-mobile-plugin-api`, as a peer dependency. The
contract is not on npm, so the app installs it from this repository's `vendor/` tarball, at
the same commit as the SDK:

    $ npm install --save-exact ./path/to/mconf-bbb-mobile-plugin-api-<version>.tgz

Install it again, by its path, on every SDK update. The tarball can change while its version
stays the same. A plain `npm install` then keeps the copy already installed, and `npm ci`
installs the copy cached under the lockfile's hash, or fails with EINTEGRITY.

npm cannot install it for the app: a git or tarball dependency whose own dependency is a
`file:` tarball fails to install. Without the contract, npm stops with E404, or, with
`legacy-peer-deps`, the app's bundler cannot resolve `@mconf/bbb-mobile-plugin-api`.

The app passes its plugins to `App` as `plugins`, a list of definitions made with the
contract's `definePlugin`. The SDK reads the list once, when `App` mounts, and calls each
plugin's `create()` for that meeting; a breakout room creates none. The SDK logs and skips a
plugin whose host API range does not include the SDK's host API version. Of plugins with the
same name, it keeps the first, and logs and skips the others.

A plugin runs only in a meeting whose server turns it on. After the join, the SDK reads the
meeting's plugin list once: the web plugins the server loaded, or failed to load, from their
manifests (`pluginManifests`, `pluginManifestsFetchUrl`). If the server rejects a manifest's URL
or its checksum, or cannot fetch or read the manifest, the list has no row with the plugin's name.

The plugin is active when a manifest with its name loaded with no failure, and when its settings
in the server's client settings set `mobile.enabled` to `true`:

```yaml
public:
  plugins:
    - name: <the plugin's name>
      settings:
        mobile:
          enabled: true
```

Any other value, or no setting, leaves the plugin off. So does a list that cannot be read, or a
load failure the server records at meeting creation (a `requiredSdkVersion` that the server's
plugin SDK does not satisfy, for example). The `mobile` key goes in the plugin's existing
`public.plugins` entry, since a `public.plugins` list in an override file replaces the base
list. The server copies these settings into a meeting when it creates it.

When the read ends, the SDK logs why each plugin is inactive (`plugin_host_not_listed`,
`plugin_host_load_failed`, `plugin_host_mobile_disabled`), or one `plugin_host_list_unavailable`
record when the list cannot be read, then one `plugin_host_activation` record. `create()` still
runs at mount for each plugin the SDK loads; activation decides which of their parts the SDK will
use. An app with no plugins reads nothing.

Once the list is read, the SDK mounts the `Headless` part of each active plugin. The part stays
mounted while the user is in the meeting: across the in-meeting screens, fullscreen and a
breakout room. It unmounts before the feedback screens open, when the user leaves, the meeting
ends or the user is removed. A leave with Android's back button unmounts it with `App`.

A part that throws in render, in an effect or in a cleanup stops, and the rest of the meeting
goes on. A cleanup that throws as `App` unmounts reaches the host app. The SDK logs a failed part
at error level (`plugin_host_part_failed`), and each mount and unmount at debug level
(`plugin_host_part_mounted`, `plugin_host_part_unmounted`).

A plugin's `useCapabilities()` reports:

- `mediaGroupAudioRouting`: the meeting's `audioBridge` is `livekit` and selective subscription
  is on (`public.media.livekit.selectiveSubscription.enabled`, on when unset). Under that
  condition the SDK subscribes to audio by media group. It is `false` until the meeting data
  arrives.
- `mediaGroupCameraRouting`: always `false`. The SDK does not route cameras by media group.
- `inBreakout`: the user has gone into a breakout room, where the main room's media is off.
- `placements`: empty. The SDK draws no plugin placement yet.

A part reads the current user with `useCurrentUser`, the meeting's users with
`useUsersBasicInfo`, its settings with `usePluginSettings`, and the app language with
`useLocale`.

- `useCurrentUser` gives the contract's fields from the app's own current-user subscription. It
  stops loading at the first result and never loads again. With no usable row it gives
  `{ loading: false }`, with the error if the read failed. Its `data` stays the same object while
  the fields are equal.
- `useUsersBasicInfo` lists every user the server shows this user, bots included with
  `bot: true`, ordered by name. Its hooks share one subscription, across plugins, and a failed
  read keeps the last list with the error, as a custom subscription does. While the user list
  is locked, a locked viewer's list holds only the moderators, without the viewer.
- `usePluginSettings` gives a copy of the plugin's whole `settings` block, `mobile` included, from
  the client settings the app downloaded at join. It has it from the first render, with no
  subscription.
- `useLocale` gives the app language as a BCP 47 tag (`pt_BR` becomes `pt-BR`), and updates when
  the user changes the language.

A part reads and writes the meeting with `useCustomSubscription` and `useCustomMutation`, over
the App's GraphQL connection. Plugin operations skip Apollo's cache, and the SDK's records of
them hold no variables.

- Hooks with the same query text and the same variables (their JSON with the top-level keys
  sorted) share one subscription, across plugins. A hook that remounts within one React commit
  keeps it, unless it failed. A failed subscription keeps its last data with the error, and
  starts again only when its arguments change or its last hook unmounts. The SDK logs the
  failure at warn level (`plugin_host_subscription_failed`).
- A mutation's trigger is `null` until its hook has mounted and the App's GraphQL socket has
  first opened. It stays set after, and its promise never rejects.
- A call fails at once when the socket is closed, or when its query and variables take over
  9,934,463 bytes in the socket's message. No call is kept for later.
- A failed call is logged at error level (`plugin_host_mutation_failed`). It shows in the
  hook's state if it is still the plugin's last call of that mutation. A call through a kept
  trigger after the plugin's last hook with that mutation unmounted is dropped and logged at
  debug level (`plugin_host_mutation_dropped`).

A part reads and writes its own data channels with `useDataChannel`, as the contract describes.
The channels must be declared in the plugin's web manifest, which the meeting loads.

- A channel's hooks share two subscriptions: one for the entries sent to every user, one for
  those sent to this user by id or role. Nothing is read until a hook mounts. A hook that
  unmounts and mounts again at once, as after a key change, keeps its reader.
- A hook keeps the channel, mode and sub-channel of its first render, for its reads and its
  writes. The web client keeps them for its reads and `pushEntry` only.
- `pushEntry` is `undefined` until the hook has mounted and the socket has first opened.
- A write fails at once when the socket is closed or its query and variables are too large, as
  a mutation does. The SDK logs it at error level (`plugin_host_data_channel_write_failed`), and
  also a write the server refuses with an error.
- A push with a falsy payload is dropped, as on the web client, and logged at debug level
  (`plugin_host_data_channel_write_dropped`).
  So is a replace or delete made while `pushEntry` is `undefined`, or after the channel's last
  hook unmounted. A kept `pushEntry` still pushes, as on the web client.
- The server refuses a payload that is not a JSON object or array, with an error. It drops some
  writes with no error: an array payload, a channel the manifest does not declare, or a write
  the manifest's permissions do not allow.
- If one of the two subscriptions fails, the hook shows the error with the other one's entries,
  so its data may lack some entries. The failed one is not started again while a hook of the
  channel stays mounted. The SDK logs it at warn level (`plugin_host_data_channel_read_failed`).

A plugin adds rows to the actions sheet with `setActionsSheetItems`, and the SDK draws them. Each
selector item becomes a row above "Change audio output", in that row's look. A tap on the row
opens the item's options in a modal list.

- Only the rows of active plugins are drawn. A row shows the item's icon, label and badge, and
  the label of the option whose `value` is the item's `value`. It follows each new set of items
  the plugin sends. A pending row shows `pendingLabel`, or "Updating…", with a spinner, and
  ignores taps.
- A tap on a row closes the sheet and opens the list. The list is at most 70 % of the window's
  height; longer lists scroll. It opens with the selected option in view.
- Picking an option closes the list and calls `onChange` on the plugin's own item. Picking the
  selected option only closes the list, as on the web client. A disabled option cannot be
  picked.
- Back, or a tap outside the list, closes it and calls nothing. An `onChange` that throws or
  returns a rejected promise is logged (`plugin_host_selector_change_failed`).
- The list closes when its item goes away or turns pending. Options added or removed while it
  is open show at once.
- `openSelector(id)` opens the list whether the sheet is open or closed. For an id with no
  selector item, or a pending one, it logs a warning and does nothing
  (`plugin_host_selector_not_found`, `plugin_host_selector_pending`).
- The list opens only while the user is in the meeting and not in a breakout room, and for an
  active plugin. It replaces an open plugin list, but never another modal, such as a poll. Then
  `openSelector` logs at info level and does nothing (`plugin_host_selector_blocked`), and a tap
  on a row only closes the sheet. While the chat is open, which a modal would close,
  `openSelector` also logs `plugin_host_selector_blocked` and does nothing.
- The SDK logs an items argument that is not a list, and treats it as an empty list, so the
  plugin's rows go away. It drops, and logs, an item of an unknown type, and each item with a
  repeated id after the first, counting the ids of items of every type.
- It also drops, and logs, an item without a string `id`, `label` or `value`, an `options` list
  or an `onChange` function. The same goes for an item whose fields cannot be read
  (`plugin_host_actions_sheet_item_unreadable`), and for an item with no option to draw.
- In an item it keeps, the SDK leaves out, and logs, options without a string value and label,
  options with a repeated value, and text fields that are not strings. An icon that is not a
  `MaterialCommunityIcons` name draws no icon, and a `value` that names no option shows no
  choice; both are logged.
- These codes start with `plugin_host_actions_sheet_`. A problem is logged when a call has it
  and the call before did not, since a plugin may send its items on every change.
- Screen readers read a row as its `accessibilityLabel` (or else its `label`), a colon and the
  selected option's label. They read each option as a radio button, as its `accessibilityLabel`
  or else its `label`; an option's description and badge are not read.
- When a row's selected option changes, the SDK announces the row's new reading. A change made
  while the row is pending is announced when the row is no longer pending. It is announced only
  if the option differs from the one the row had before it turned pending. A row's first
  selected option is not announced.

A plugin shows a notice with `notify`. The SDK draws it in a bar of the same look as the app's
notification bar, with the plugin's own text, which is never translated.

- A plugin notice never takes the place of one of the app's notices. It waits while the app
  shows a notice, and shows once the bar has been free for half a second. That wait applies to
  every notice, even on a bar that was already free.
- An app notice that arrives while a plugin notice shows takes the bar at once. The plugin
  notice comes back afterwards, for the time it had left, and at least 1 second.
- Plugin notices show one at a time, oldest first, whichever plugin raised them. They show
  only in the meeting, outside a breakout room, and for an active plugin. While the user is in
  a breakout room, the main room's notices wait for the user to come back.
- A notice stays 5 seconds, as the app's own toasts do. A `sticky` notice stays until the user
  presses its close button. An `error` notice shows an alert icon before its text. The bar
  shows at most 4 lines of text.
- Screen readers announce a notice once, the first time it shows, with its full text. An
  `error` notice is announced with the app's word for "Error" before the text.
- The SDK logs and ignores a notice that is not an object or has no message text
  (`plugin_host_notice_invalid`). It shows an unknown `level` as `info`, and treats a `sticky`
  that is not a boolean as `false`; both are logged with the same code. The logs carry the
  message's type and length, never its text.
- A notice equal to one of the same plugin's notices waiting or showing adds nothing, and does
  not restart its time. The web client restarts it instead; here, one notice at a time holds
  the bar, so a repeated notice could hold it for good.
- A plugin may have 10 notices waiting, besides one taken off the bar to come back. A further
  one drops the plugin's oldest waiting notice that is neither sticky nor already shown, or
  else is dropped itself. Each outcome is logged (`plugin_host_notice_queue_full`), again when
  a call meets the other one. As for the actions sheet, a problem is logged only on the
  first of a run of calls that have it.
- Without a log, the SDK drops every notice, shown or waiting, of a plugin that is not active,
  and every notice when the user leaves the meeting.
- `notify` never throws. A failure inside it is logged (`plugin_host_notice_failed`).

## Breakout rooms

Breakout rooms are handled by this same package: a breakout is the root `App`
mounted a second time (with `isBreakout`) inside the main room, each mount
owning its own store, LiveKit room and media managers (see `src/app-instance`).
No extra dependency or separate breakout tag is needed.

## How to run
To run the sdk as standalone just switch the flag on the settings.json:

```json
"dev": true,
```

Edit the App.js file and add your server join url to the defaultJoinURL string

Android:

    $ npx expo run:android
    
if it crashes with an error message with something like: ANDROID_SDK_ENVIRONMENT missing...

    $ export ANDROID_HOME=$HOME/Android/Sdk
    $ export PATH=$PATH:$ANDROID_HOME/tools

```bash
# mac
export ANDROID_SDK_ROOT="$HOME/Library/Android/sdk"
# linux
export ANDROID_SDK_ROOT="$HOME/Android/sdk"
```
if it results in a error with gradle:
    $ cd android && ./gradlew clean
          
iOS:
    $ npx expo run:ios

### Loading a plugin from a folder

A standalone development build can load plugins from folders on disk. Set
`BBB_SDK_DEV_PLUGINS` to the plugin folders, separated as in `PATH`, when Metro starts:

    $ BBB_SDK_DEV_PLUGINS=/path/to/plugin npx expo run:android

Each folder is a package whose entry (`react-native`, else `browser`, else `main`) is its built
code and whose default export is a plugin definition; Metro watches the folders. After a
rebuild of a plugin, reload the app: Fast Refresh keeps the plugins created when `App` mounted.
React, React Native and the plugin contract resolve to this app's copies; host apps run their
own Metro and never load these folders.

With plugins loaded, leaving the meeting mounts a new `App`, which joins again with fresh
plugin state.

## License

bbb-mobile-sdk is released under the [MIT License](https://github.com/mconf/bbb-mobile-sdk/blob/dev/LICENSE.md).
