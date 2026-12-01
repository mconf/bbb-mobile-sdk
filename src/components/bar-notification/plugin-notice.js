import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Feather } from '@expo/vector-icons';
import { useAppInstance } from '../../app-instance/context';
import { PLUGIN_NOTICE_ERROR_KEY } from '../../plugins/notices';
import Colors from '../../constants/colors';
import Styled from './styles';

// The plugins' notice, drawn in the notification bar's place and look while the app shows
// none of its own (see src/plugins/notices.ts). Its text is the plugin's, never a
// translation key.
const PluginNotice = ({ notices }) => {
  const notice = notices.useShown();
  const detailedInfo = useSelector((state) => state.layout.detailedInfo);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const { t } = useTranslation();

  // The store shows notices only while a bar is mounted to draw them.
  useEffect(() => notices.mountBar(), [notices]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: notice ? 1 : 0,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [notice]);

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: detailedInfo ? -100 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [detailedInfo]);

  if (!notice) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        transform: [{ translateY: slideAnim }],
        opacity: fadeAnim,
        width: '100%',
        bottom: 20,
      }}
    >
      <Styled.Container pointerEvents="box-none">
        <Styled.NotificationContainer>
          {notice.level === 'error' && (
            <Styled.NoticeIcon>
              <Feather
                name="alert-circle"
                size={16}
                color={Colors.white}
                accessibilityLabel={t(PLUGIN_NOTICE_ERROR_KEY)}
              />
            </Styled.NoticeIcon>
          )}
          <Styled.TextContainer>
            <Styled.Text numberOfLines={4}>
              {notice.message}
            </Styled.Text>
          </Styled.TextContainer>
          {notice.sticky && (
            <Styled.DismissButton
              icon="close"
              iconColor={Colors.white}
              size={16}
              accessibilityLabel={t('app.modal.close')}
              onPress={() => notices.close(notice.id)}
            />
          )}
        </Styled.NotificationContainer>
      </Styled.Container>
    </Animated.View>
  );
};

const PluginNoticeBar = () => {
  const { pluginNotices } = useAppInstance();

  if (!pluginNotices) {
    return null;
  }

  return <PluginNotice notices={pluginNotices} />;
};

export default PluginNoticeBar;
