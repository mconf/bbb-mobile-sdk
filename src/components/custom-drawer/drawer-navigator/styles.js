import styled from 'styled-components/native';
import iconButton from '../../icon-button';
import Colors from '../../../constants/colors';
import Fonts from '../../../constants/fonts';
import Tag from '../../tag';
import { Text } from '../../typography';

const DrawerIcon = styled(iconButton)`
  position: absolute;
`;

const NotificationIcon = styled(iconButton)`
  position: absolute;
  right: 8px;
  padding: 0px;
  margin: 0px;
`;

const HeaderTitleContainer = styled.View`
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  width: 100%;
  gap: 10px;
`;

const HeaderTitleText = styled(Text)`
  color: ${Colors.white};
  text-align: center;
  font-size: 20px;
  font-weight: 600;
  max-width: 80%;
`;

const HeaderRight = styled.View`
  flex-direction: row;
  align-items: center;
  gap: 24px;
  margin-right: 12px;
`;

const BetaTag = styled(Tag)`
  position: absolute;
  right: 12px;
`;

// Landscape: header content height (default on Android is 56),
// without the status bar inset
const LANDSCAPE_HEADER_HEIGHT = 44;
// Landscape: fixed-width side drawer instead of 80% of the (wide) screen
const LANDSCAPE_DRAWER_WIDTH = 360;

const ScreenOptions = {
  contentOptions: {
    style: {
      backgroundColor: 'black',
      flex: 1,
    },
  },
  drawerStyle: {
    width: '80%',
    backgroundColor: Colors.white,
  },
  drawerItemStyle: {
    borderRadius: 8,
  },
  drawerLabelStyle: {
    textAlign: 'left',
    textAlignVertical: 'center',
    paddingLeft: 12,
    fontSize: 16,
    fontFamily: Fonts.regular,
    fontWeight: '400',
    lineHeight: 18,
  },
  sceneStyle: { backgroundColor: Colors.blueBackgroundColor },
  drawerActiveBackgroundColor: Colors.blue,
  drawerInactiveBackgroundColor: Colors.lightGray100,
  drawerActiveTintColor: Colors.white,
  drawerInactiveTintColor: Colors.lightGray400,
  headerStyle: { backgroundColor: Colors.blue },
  headerTitleContainerStyle: { maxWidth: '75%' },
  headerTintColor: Colors.white,
  headerTitleAlign: 'center',
};

export default {
  DrawerIcon,
  NotificationIcon,
  HeaderTitleContainer,
  HeaderTitleText,
  HeaderRight,
  BetaTag,
  ScreenOptions,
  LANDSCAPE_HEADER_HEIGHT,
  LANDSCAPE_DRAWER_WIDTH,
};
