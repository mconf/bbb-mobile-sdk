import type { MockHostController } from '../../src/testing/index.js';
import type { HostHarness } from './suite.js';

// The harness members for the hooks that only read data, on the mock host, which returns
// what a test sets.
export const mockReadMembers = (controller: MockHostController): Pick<HostHarness, 'setMeetingUsers'> => ({
  setMeetingUsers: (users) => controller.setUsersBasicInfo({ loading: false, data: { user: users } }),
});
