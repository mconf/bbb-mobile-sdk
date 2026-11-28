import type { MockHostController } from '../../src/testing/index.js';
import type { ChannelWrite, HostHarness } from './suite.js';

// The data-channel members of a harness built on the mock host. The mock returns what a
// test sets as the data of every read mode.
export const mockChannelMembers = (controller: MockHostController): Pick<
  HostHarness, 'setChannelEntries' | 'failChannelRead' | 'channelWrites' | 'debugLogCount'
> => ({
  setChannelEntries: (channelName, subChannelName, entries) => {
    controller.setDataChannelEntries(channelName, { loading: false, data: entries }, subChannelName);
  },
  failChannelRead: (channelName, subChannelName, error) => {
    controller.setDataChannelEntries(channelName, { loading: false, error }, subChannelName);
  },
  channelWrites: () => controller.dataChannelWrites.map((write): ChannelWrite => {
    const { channelName, subChannelName } = write;
    if (write.type === 'push') return { type: 'push', channelName, subChannelName, payload: write.payload };
    if (write.type === 'replace') {
      return { type: 'replace', channelName, subChannelName, entryId: write.entryId, payload: write.payload };
    }
    return { type: 'delete', channelName, subChannelName, entryIds: write.entryIds };
  }),
  debugLogCount: () => controller.logs.filter((entry) => entry.level === 'debug').length,
});
