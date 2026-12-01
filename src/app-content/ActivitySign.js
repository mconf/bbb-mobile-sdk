import { useEffect } from 'react';
import { useMutation } from '@apollo/client';
import ActivitySignQueries from '../components/custom-drawer/queries';
import useCurrentUser from '../graphql/hooks/useCurrentUser';
import logger from '../services/logger';

// Answers the server's inactivity check on the user's behalf. akka-apps sets
// inactivityWarningDisplay when it inspects this user and ejects them if no
// activity sign arrives within inactivityWarningTimeoutSecs. The web client
// shows a modal at this point; the app answers it automatically.
export const ActivitySignProvider = () => {
  const [dispatchSendActivitySign] = useMutation(ActivitySignQueries.USER_SEND_ACTIVITY_SIGN);
  const { data: currentUserData } = useCurrentUser();
  const inactivityWarningDisplay = currentUserData?.user_current[0]?.inactivityWarningDisplay;

  useEffect(() => {
    if (!inactivityWarningDisplay) return;
    dispatchSendActivitySign().catch((error) => {
      logger.error({
        logCode: 'activity_sign_failed',
        extraInfo: { errorMessage: error?.message },
      }, 'Failed to answer the inactivity check');
    });
  }, [inactivityWarningDisplay, dispatchSendActivitySign]);

  return null;
};
