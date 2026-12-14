import { forwardRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { Input, Text, type InputProps } from '../../ui';
import { phoneDigits } from './address-rules';

export type PhoneInputProps = Omit<InputProps, 'prefix' | 'keyboardType' | 'maxLength' | 'onChangeText'> & {
  /** Receives the cleaned local number: digits only, at most 10. */
  onChangeText: (digits: string) => void;
};

/** Indian mobile number field: shows +91, takes digits only and stops at 10, including when a +91 number is pasted or autofilled. */
export const PhoneInput = forwardRef<TextInputInstance, PhoneInputProps>(function PhoneInput({ onChangeText, label = 'Mobile number', ...rest }, ref) {
  return (
    <Input
      ref={ref}
      label={label}
      prefix={<Text variant="body">+91</Text>}
      keyboardType="number-pad"
      textContentType="telephoneNumber"
      autoComplete="tel"
      onChangeText={(v) => onChangeText(phoneDigits(v))}
      {...rest}
    />
  );
});
