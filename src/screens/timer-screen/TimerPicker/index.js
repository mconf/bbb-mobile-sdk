import React, { useState } from 'react';
import {
  Platform,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import Colors from '../../../constants/colors';
import Styled from './styles'

const TimerPicker = ({
  onSelect,
  selectedValue,
  min = 0,
  max = 59,
}) => {
  const [modalVisible, setModalVisible] = useState(false);

  const pickerItems = Array.from({ length: max - min + 1 }, (_, i) => ({
    key: i + 1,
    // Two digits, like a clock: every value fills the same width next to the
    // chevron instead of a lone digit floating at the left
    label: `${i + min}`.padStart(2, '0'),
    value: i + 1,
  }));

  if (Platform.OS === 'ios') {
    return (
      <>
        <Styled.Button onPress={() => setModalVisible(true)}>
          <Styled.ButtonText>
            {pickerItems.find((item) => item.value === selectedValue)?.label ??
              ''}
          </Styled.ButtonText>
        </Styled.Button>

        <Modal
          transparent
          animationType="slide"
          visible={modalVisible}
          onRequestClose={() => setModalVisible(false)}
        >
          <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
            <Styled.ModalOverlay>
              <TouchableWithoutFeedback>
                <Styled.ModalContent>
                  <Picker
                    selectedValue={selectedValue}
                    onValueChange={(itemValue) => onSelect(itemValue)}
                    style={{
                      width: 100,
                      alignSelf: 'center',
                      fontSize: 24,
                    }}
                  >
                    {pickerItems.map(({ key, label, value }) => (
                      <Picker.Item
                        key={key}
                        label={label}
                        value={value}
                        style={{ textAlign: 'center', fontSize: 24 }}
                      />
                    ))}
                  </Picker>
                </Styled.ModalContent>
              </TouchableWithoutFeedback>
            </Styled.ModalOverlay>
          </TouchableWithoutFeedback>
        </Modal>
      </>
    );
  }

  return (
    <Picker
      selectedValue={selectedValue}
      onValueChange={(itemValue) => onSelect(itemValue)}
      mode="dropdown"
      // Android draws the value at the left edge and the chevron at the right,
      // so the width sets the gap between them: just enough for two digits
      style={{
        width: 96,
        height: 80,
        alignSelf: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        fontSize: 24,
        color: Colors.lightGray400,
      }}
      dropdownIconColor={Colors.lightGray400}
      dropdownIconRippleColor={'gray'}
    >
      {
        pickerItems.map(({ key, label, value }) => (
          <Picker.Item
            key={key}
            label={label}
            value={value}
            // Dropdown rows: explicit dark text on white, so they stay readable
            // whatever the device theme makes the popup background
            color={Colors.lightGray400}
            style={{ textAlign: 'center', fontSize: 24, backgroundColor: Colors.white }}
          />
        ))
      }
    </Picker>
  );
};

export default TimerPicker;
