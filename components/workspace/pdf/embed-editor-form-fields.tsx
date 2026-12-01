import { createCapabilityToken, definePlugin } from '@embedpdf/core';
import { useForm, type FieldControl, type FieldControlProps, type FormFieldRef } from '@embedpdf/react/form';
import { createContext, useContext } from 'react';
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

export const signatureFieldControls: readonly FieldControl[] = [{
  for: widget => widget.control === 'signature' && !widget.signed,
  component: SignatureControl,
}];
