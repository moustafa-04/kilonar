import { type RefObject, useRef, useState } from 'react';
import { Pressable, type StyleProp, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View, type ViewStyle } from 'react-native';

/** The input behind every number. A tap selects what's there, so typing replaces it; a swipe that starts on it scrolls the page. */
export function NumberInput({
  ref,
  value,
  onFocus,
  onBlur,
  keyboardType = 'decimal-pad',
  boxStyle,
  ...rest
}: Omit<TextInputProps, 'ref' | 'value' | 'selectTextOnFocus'> & {
  ref?: RefObject<TextInputInstance | null>;
  value: string;
  /** How it sits among its neighbours; `style` is for the input itself. */
  boxStyle?: StyleProp<ViewStyle>;
}) {
  const own = useRef<TextInputInstance>(null);
  const input = ref ?? own;
  const [focused, setFocused] = useState(false);
  return (
    <View style={boxStyle}>
      <TextInput
        {...rest}
        ref={input}
        value={value}
        keyboardType={keyboardType}
        // Not selectTextOnFocus: Android then selects at the next layout. In an empty field that comes with the first
        // digit, and the second one takes its place.
        onFocus={(event) => {
          setFocused(true);
          input.current?.setSelection(0, value.length);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
      />
      {/* Centred text makes Android think the input scrolls sideways, so it keeps every swipe from the page. This takes them first. */}
      {focused ? null : (
        <Pressable accessible={false} importantForAccessibility="no" onPress={() => input.current?.focus()} style={StyleSheet.absoluteFill} />
      )}
    </View>
  );
}
