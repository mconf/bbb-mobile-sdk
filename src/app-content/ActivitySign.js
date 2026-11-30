import { useEffect } from 'react';
import { useMutation } from '@apollo/client';
import ActivitySignQueries from '../components/custom-drawer/queries';
import useCurrentUser from '../graphql/hooks/useCurrentUser';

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
      console.warn('Failed to send activity sign', error);
    });
  }, [inactivityWarningDisplay, dispatchSendActivitySign]);

  return null;
};
