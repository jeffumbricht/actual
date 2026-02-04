import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { styles } from '@actual-app/components/styles';
import { View } from '@actual-app/components/view';

import { type IntegerAmount } from 'loot-core/shared/util';

import {
  Modal,
  ModalCloseButton,
  ModalHeader,
} from '@desktop-client/components/common/Modal';
import {
  FieldLabel,
  InputField,
} from '@desktop-client/components/mobile/MobileForms';
import { AmountInput } from '@desktop-client/components/util/AmountInput';
import { type Modal as ModalType } from '@desktop-client/modals/modalsSlice';

type SplitWithTaxModalProps = Extract<
  ModalType,
  { name: 'split-with-tax' }
>['options'];

export function SplitWithTaxModal({
  transactionAmount,
  onSubmit,
}: SplitWithTaxModalProps) {
  const { t } = useTranslation();
  const [taxAmount, setTaxAmount] = useState<IntegerAmount>(0);
  const [numSplits, setNumSplits] = useState('2');

  const _onSubmit = () => {
    const splits = parseInt(numSplits, 10);
    if (taxAmount !== null && splits > 0 && splits <= 100) {
      onSubmit(taxAmount, splits);
    }
  };

  const isValidNumSplits = () => {
    const splits = parseInt(numSplits, 10);
    return !isNaN(splits) && splits > 0 && splits <= 100;
  };

  return (
    <Modal name="split-with-tax">
      {({ state: { close } }) => (
        <>
          <ModalHeader
            title={t('Split Transaction with Tax')}
            rightContent={<ModalCloseButton onPress={close} />}
          />
          <View>
            <FieldLabel title={t('Tax amount:')} flush />
            <InitialFocus>
              <AmountInput
                value={taxAmount}
                autoDecimals
                style={{
                  marginLeft: styles.mobileEditingPadding,
                  marginRight: styles.mobileEditingPadding,
                }}
                inputStyle={{
                  height: styles.mobileMinHeight,
                }}
                onUpdate={setTaxAmount}
                onEnter={() => {}}
              />
            </InitialFocus>
          </View>

          <View>
            <FieldLabel title={t('Number of splits:')} />
            <InputField
              type="number"
              defaultValue={numSplits}
              onChangeValue={value => setNumSplits(value)}
              style={{
                marginLeft: styles.mobileEditingPadding,
                marginRight: styles.mobileEditingPadding,
              }}
            />
          </View>

          <View
            style={{
              justifyContent: 'center',
              alignItems: 'center',
              paddingTop: 10,
            }}
          >
            <Button
              variant="primary"
              style={{
                height: styles.mobileMinHeight,
                marginLeft: styles.mobileEditingPadding,
                marginRight: styles.mobileEditingPadding,
              }}
              isDisabled={!isValidNumSplits()}
              onPress={() => {
                _onSubmit();
                close();
              }}
            >
              <Trans>Split</Trans>
            </Button>
          </View>
        </>
      )}
    </Modal>
  );
}
