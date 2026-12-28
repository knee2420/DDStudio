import { Radio, RadioGroup } from 'design-kit/core/inputs/radio-group';

export type Choices<T extends string> = Readonly<Record<T, { label: string; detail: string }>>;

export function ChoiceList<T extends string>({ label, choices, value, onChange }: { label: string; choices: Choices<T>; value: T; onChange: (value: T) => void }) {
  return (
    <RadioGroup aria-label={label} value={value} onValueChange={(next) => onChange(next as T)}>
      {(Object.keys(choices) as T[]).map((each) => (
        <label key={each} className="app-context-choice"><Radio value={each} /><span>{choices[each].label}<small>{choices[each].detail}</small></span></label>
      ))}
    </RadioGroup>
  );
}
