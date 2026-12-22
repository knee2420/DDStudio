import { Accordion as BaseAccordion } from '@base-ui/react/accordion';
import { ChevronDown } from 'lucide-react';
import { mergeClassName } from '../../../shared/cn';
import './accordion.css';

function Root({ className, ...props }: BaseAccordion.Root.Props) {
  return <BaseAccordion.Root className={mergeClassName('dd-accordion', className)} {...props} />;
}

function Item({ className, ...props }: BaseAccordion.Item.Props) {
  return <BaseAccordion.Item className={mergeClassName('dd-accordion-item', className)} {...props} />;
}

function Header({ className, ...props }: BaseAccordion.Header.Props) {
  return <BaseAccordion.Header className={mergeClassName('dd-accordion-header', className)} {...props} />;
}

function Trigger({ className, children, ...props }: BaseAccordion.Trigger.Props) {
  return (
    <BaseAccordion.Trigger className={mergeClassName('dd-accordion-trigger', className)} {...props}>
      <span>{children}</span>
      <ChevronDown size={14} className="dd-accordion-chevron" />
    </BaseAccordion.Trigger>
  );
}

function Panel({ className, ...props }: BaseAccordion.Panel.Props) {
  return <BaseAccordion.Panel className={mergeClassName('dd-accordion-panel', className)} {...props} />;
}

export const Accordion = Object.assign(Root, {
  Root,
  Item,
  Header,
  Trigger,
  Panel,
});
