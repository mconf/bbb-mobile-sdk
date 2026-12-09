import styled from 'styled-components/native';
import ModalScrollCard from '../../../../components/modal/scroll-card';

const Container = styled.Pressable`
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  gap: 12px;
`;

// Card that fits the screen (height cap + scroll, centered in landscape)
const InsideContainer = styled(ModalScrollCard)`
  transform: scale(0.9);
`;

export default {
  Container,
  InsideContainer
};
