import { useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppInstance } from '../app-instance/context';

// Gives the plugin host this App's language (locale.ts). useTranslation re-renders on
// every language change.
const usePluginLocale = () => {
  const { pluginLocale } = useAppInstance();
  const { i18n } = useTranslation();
  const { language } = i18n;

  useLayoutEffect(() => { pluginLocale.set(language); }, [pluginLocale, language]);
};

export default usePluginLocale;
