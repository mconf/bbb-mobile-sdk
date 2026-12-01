// The cases the mock host skips; its TSDoc lists why. It returns the locale as set, a
// custom subscription's result by query text alone, and data-channel entries as set,
// unsorted, in every mode. It is ready from the first render. It has no app notices.
export const MOCK_SKIPS: readonly string[] = [
  'turns an app language written with an underscore (pt_BR) into a BCP 47 tag (pt-BR)',
  'returns the previous result, then loading with no data, then the new data after its arguments change',
  'goes straight to the new data when another hook already holds the new arguments',
  'sets the trigger only once it can send the mutation',
  'sets pushEntry only once it can write, and drops a replace or delete made before then with a debug log',
  'returns entries newest first by createdAt',
  'delivers every entry first, then only the entries each update added or replaced, in the latest-item mode',
  "delivers the channel's newest entry after any delete in the latest-item mode",
  'delivers only entries created at or after the moment the hook subscribed, by the device clock, in the new-items mode',
  'delivers nothing for a delete that leaves entries in the channel, in the new-items mode',
  'delivers an empty list on a reset, or when deletes empty the channel, in the latest-item and new-items modes',
  "shares one reader among the hooks of a plugin that read one channel, sub-channel and mode: a later hook gets the last delivery and the first hook's subscribe time",
  'shows a plugin notice after an app notice, never in its place',
];
