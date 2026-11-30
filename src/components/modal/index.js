import { useSelector } from 'react-redux';
import BreakoutInviteModal from '../../screens/breakout-room-screen/breakout-invite-modal';
import PickRandomUserModal from '../../screens/pick-random-user-screen/modal';
import CantCreatePollModal from '../../screens/poll-screen/modals/cant-create-poll';
import PublishedPollModal from '../../screens/poll-screen/modals/published-poll';
import ReceivePollModal from '../../screens/poll-screen/modals/receive-poll';
import AudioDeviceSelectorModal from '../actions-bar/audio-device-selector-control/audio-device-selector-modal';
import RecordControlsModal from '../record/modals/record-controls-modal';
import RecordStatusModal from '../record/modals/record-status-modal';
import CantScreenshareModal from '../screenshare/modals/cant-screenshare';
import ScreenshareFailedModal from '../screenshare/modals/screenshare-failed';
import NotImplementedModal from './not-implemented';
import PluginSelectorModal from '../plugin-selector';
import { PLUGIN_SELECTOR_PROFILE } from '../../plugins/app-actions-sheet';

const MODAL_COMPONENTS = {
  pick_random_user: PickRandomUserModal,
  breakout_invite: BreakoutInviteModal,
  audio_device_selector: AudioDeviceSelectorModal,
  not_implemented: NotImplementedModal,
  create_poll_permission: CantCreatePollModal,
  screenshare_permission: CantScreenshareModal,
  screenshare_error: ScreenshareFailedModal,
  receive_poll: ReceivePollModal,
  poll_published: PublishedPollModal,
  record_controls: RecordControlsModal,
  record_status: RecordStatusModal,
  [PLUGIN_SELECTOR_PROFILE]: PluginSelectorModal,
};

const ModalControllerComponent = () => {
  const modalCollection = useSelector((state) => state.modal);
  const ModalComponent = MODAL_COMPONENTS[modalCollection.profile];

  if (!ModalComponent) {
    return null;
  }

  return <ModalComponent />;
};

export default ModalControllerComponent;
