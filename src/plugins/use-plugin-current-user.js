import { useLayoutEffect } from 'react';
import { useAppInstance } from '../app-instance/context';
import useCurrentUser from '../graphql/hooks/useCurrentUser';

// Gives the plugin host this App's current user (current-user.ts), from the app's own
// subscription.
const usePluginCurrentUser = () => {
  const { pluginCurrentUser } = useAppInstance();
  const result = useCurrentUser();

  useLayoutEffect(() => { pluginCurrentUser.set(result); }, [pluginCurrentUser, result]);
};

export default usePluginCurrentUser;
