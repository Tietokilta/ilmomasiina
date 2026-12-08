import React from "react";

import RWCombobox, { ComboboxProps } from "react-widgets/Combobox";

type Props<TDataItem> = ComboboxProps<TDataItem> & {
  /** Set by `FieldRow`. Shown like Bootstrap's `isInvalid`, since react-widgets has no invalid state. */
  isInvalid?: boolean;
};

/** react-widgets Combobox that accepts react-bootstrap's `isInvalid`, instead of passing it to the DOM. */
export default function Combobox<TDataItem>({ isInvalid, className = "", ...props }: Props<TDataItem>) {
  return <RWCombobox {...props} className={`${className} ${isInvalid ? "is-invalid" : ""}`} />;
}
