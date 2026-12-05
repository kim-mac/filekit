import { createCapabilityToken, definePlugin } from '@embedpdf/core';
import { useForm, type FieldControl, type FieldControlProps, type FormFieldRef } from '@embedpdf/react/form';
import { createContext, useContext } from 'react';
import { Select, SelectOption } from '../../ui/select';
import styles from './embed-editor.module.css';

interface SignatureFields {
  apply(field: FormFieldRef, appearance: Blob): Promise<void>;
}

export const signatureFieldsToken = createCapabilityToken<SignatureFields>('filekit-signature-fields');
export const signatureFieldsPlugin = definePlugin({
  id: 'filekit-signature-fields',
  token: signatureFieldsToken,
  scope: 'document',
  create: ({ doc }) => ({
    api: {
      async apply(field, appearance) {
        await doc.forms.setSignatureAppearance(field, new Uint8Array(await appearance.arrayBuffer()));
      },
    },
  }),
});

export const SignField = createContext<(field: FormFieldRef) => void>(() => {});

function SignatureControl({ widget, native }: FieldControlProps) {
  const sign = useContext(SignField);
  const form = useForm();
  if (widget.disabled || !widget.canFill || form.getWidget(widget.ref)?.hasMark) return <>{native}</>;
  return <button type="button" className={styles.formSignature} data-filekit-placement-control
    aria-label={`Sign here: ${widget.label}`} title={`Sign here: ${widget.label}`}
    onClick={() => sign(widget.fieldRef)}>Sign here</button>;
}

function FormDropdown({ widget, setValue }: FieldControlProps) {
  if (widget.control !== 'choice') return null;
  const selected = widget.options.findIndex(option => option.value === widget.selected[0]);
  return <span className={styles.formDropdown}>
    <Select aria-label={widget.label} value={selected} disabled={widget.disabled}
      onValueChange={next => { void setValue({ value: widget.options[Number(next)]?.value ?? null }); }}>
      {selected < 0 && <SelectOption value={-1} disabled>Choose an option</SelectOption>}
      {widget.options.map((option, index) => <SelectOption key={index} value={index}>{option.label}</SelectOption>)}
    </Select>
  </span>;
}

export const formFieldControls: readonly FieldControl[] = [
  { for: widget => widget.control === 'signature' && !widget.signed, component: SignatureControl },
  { for: widget => widget.control === 'choice' && widget.kind === 'combo', component: FormDropdown },
];
