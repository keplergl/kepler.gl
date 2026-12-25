// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import React, {Component, ElementType} from 'react';
import classNames from 'classnames';
import styled, {IStyledComponent} from 'styled-components';
import {INIT_FILTER_ITEMS_IN_DROPDOWN} from '@kepler.gl/constants';
import {BaseComponentProps} from '../../types';

const LEFT_BUTTON = 0;

export const classList = {
  list: 'list-selector',
  listHeader: 'list__header',
  listSection: 'list__section',
  listItem: 'list__item',
  listItemAnchor: 'list__item__anchor',
  listItemFixed: 'list__item__fixed'
};

export type ListItemProps<Option> = {
  value: Option;
  displayOption: (opt: Option) => React.ReactNode;
  disabled?: boolean;
  light?: boolean;
};

const defaultDisplay = d => d;
export const ListItem = ({value, displayOption = defaultDisplay, disabled}: ListItemProps<any>) => {
  const displayValue = displayOption(value);
  const title =
    typeof displayValue === 'string' || typeof displayValue === 'number'
      ? String(displayValue)
      : undefined;
  return (
    <span title={title} className={classNames(classList.listItemAnchor, {disabled})}>
      {displayValue}
    </span>
  );
};

export type DropdownListWrapperProps = BaseComponentProps & {
  $light?: boolean;
};

const DropdownListWrapper: IStyledComponent<
  'web',
  DropdownListWrapperProps
> = styled.div<DropdownListWrapperProps>`
  background-color: ${props =>
    props.$light ? props.theme.dropdownListBgdLT : props.theme.dropdownListBgd};
  border-top: 1px solid
    ${props =>
      props.$light ? props.theme.dropdownListBorderTopLT : props.theme.dropdownListBorderTop};
  ${props => (props.$light ? props.theme.dropdownListLT : props.theme.dropdownList)};
`;

const DropdownFooterWrapper = styled.div`
  height: '0px';
`;

type Option = string | number | boolean | object | any;
// TODO: make Option a generic type
interface DropdownListProps {
  options?: Option[];
  allowCustomValues?: number;
  customClasses?: {listHeader?: string; listItem?: string; results?: string};
  customValues?: any[];
  customValue?: string | null;
  customListItemComponent?: ElementType;
  customListHeaderComponent?: ElementType;
  selectionIndex?: number;
  onOptionSelected?: (option: Option, event: React.MouseEvent) => void;
  displayOption?: (option: Option) => React.ReactNode;
  defaultClassNames?: boolean;
  areResultsTruncated?: boolean;
  resultsTruncatedMessage?: string;
  listItemComponent?: ElementType;
  light?: boolean;
  fixedOptions?: any[];
  selectedItems?: any[]; // Passed through by Typeahead
}

interface DropdownListState {
  options: Array<any> | null;
}

export default class DropdownList extends Component<DropdownListProps, DropdownListState> {
  static defaultProps = {
    customClasses: {},
    customListItemComponent: ListItem,
    customListHeaderComponent: null,
    allowCustomValues: 0,
    customValues: [],
    displayOption: defaultDisplay,
    onOptionSelected: () => {
      return;
    },
    defaultClassNames: true,
    selectionIndex: null
  };

  initNumberOfOptions: number;
  page: number;
  prevY: number;
  loadingRef: React.RefObject<HTMLDivElement | null>;
  observer: IntersectionObserver | undefined;

  constructor(props) {
    super(props);

    this.state = {options: []};
    this.initNumberOfOptions = INIT_FILTER_ITEMS_IN_DROPDOWN;
    this.page = 0;
    this.prevY = 0;
    this.loadingRef = React.createRef<HTMLDivElement | null>();
  }

  componentDidMount() {
    const options = this._getOptions(this.page);
    this.setState({options});

    const divOptions = {
      root: null,
      rootMargin: '0%',
      threshold: 1.0
    };

    if (this.loadingRef.current) {
      this.observer = new IntersectionObserver(this.handleObserver, divOptions);
      this.observer.observe(this.loadingRef.current);
    }
  }

  getSnapshotBeforeUpdate(prevProps: DropdownListProps) {
    if (prevProps.options !== this.props.options) {
      // check if user searching, reset state.options at the first time
      const options = this._getOptions(0);
      this.setState({options});
    }
    return null;
  }

  // prevent console warning: getSnapshotBeforeUpdate() should be used with componentDidUpdate().
  componentDidUpdate() {
    return;
  }

  componentWillUnmount() {
    if (this.loadingRef.current) {
      this.observer?.unobserve(this.loadingRef?.current);
      this.page = 0;
      this.prevY = 0;
    }
  }

  handleObserver = entities => {
    const y = entities[0].boundingClientRect.y;
    if (this.prevY > y) {
      const options = this._getOptions(this.page);
      if (options) this.setState({options});
    }
    this.prevY = y;
  };

  _getOptions(page) {
    if (!this.props.options) {
      return [];
    }

    const n = this.props.options.length;
    if (n === 0) {
      return [];
    }
    const start = page * this.initNumberOfOptions;
    const end = start + this.initNumberOfOptions > n ? n : start + this.initNumberOfOptions;

    if (start < end && end <= n) {
      this.page = page + 1;
      // in case of user searching, props.options will be updated
      // so "page" value will be set to 0 and previous state.options will be discarded
      return [
        ...(page > 0 ? this.state.options || [] : []),
        ...this.props.options.slice(start, end)
      ];
    }

    return null;
  }

  _onClick(result, event) {
    event.preventDefault();
    const isPrimaryMouseDown = event.type === 'mousedown' && event.button === LEFT_BUTTON;
    const isClickOnlyActivation = event.type === 'click' && !event.detail;
    if (isPrimaryMouseDown || isClickOnlyActivation) {
      this.props.onOptionSelected?.(result, event);
    }
  }

  render() {
    const {
      fixedOptions,
      light,
      allowCustomValues = 0,
      customListItemComponent: CustomListItemComponent = ListItem
    } = this.props;
    const {displayOption: display = defaultDisplay} = this.props;

    // Don't render if there are no options to display
    if (!this.props.options?.length && allowCustomValues <= 0) {
      return <div />;
    }

    const hasCustomValue = allowCustomValues > 0 && this.props.customValue != null;
    const customOffset = hasCustomValue ? 1 : 0;
    const fixedOffset = Array.isArray(fixedOptions) ? fixedOptions.length : 0;
    const valueOffset = fixedOffset + customOffset;

    // onMouseDown works around #205; onClick handles non-pointer activation.
    return (
      <DropdownListWrapper
        className={classNames(classList.list, this.props.customClasses?.results)}
        $light={light}
      >
        {this.props.customListHeaderComponent ? (
          <div className={classNames(classList.listHeader, this.props.customClasses?.listHeader)}>
            <this.props.customListHeaderComponent />
          </div>
        ) : null}

        {hasCustomValue ? (
          <div
            className={classNames(classList.listItem, this.props.customClasses?.listItem, {
              hover: this.props.selectionIndex === 0
            })}
            onMouseDown={e => this._onClick(this.props.customValue, e)}
            onClick={e => this._onClick(this.props.customValue, e)}
          >
            <CustomListItemComponent value={this.props.customValue} displayOption={display} />
          </div>
        ) : null}

        {fixedOffset > 0 ? (
          <div className={classList.listSection}>
            {fixedOptions?.map((value, i) => (
              <div
                className={classNames(
                  classList.listItem,
                  {
                    hover: this.props.selectionIndex === i + customOffset,
                    [classList.listItemFixed]: true
                  },
                  this.props.customClasses?.listItem
                )}
                key={`${display(value)}_${i}`}
                onMouseDown={e => this._onClick(value, e)}
                onClick={e => this._onClick(value, e)}
              >
                <CustomListItemComponent value={value} displayOption={display} light={light} />
              </div>
            ))}
          </div>
        ) : null}

        {this.state.options?.map((value, i) => (
          <div
            className={classNames(
              classList.listItem,
              {
                hover: this.props.selectionIndex === i + valueOffset,
                // rich labels are new elements on every call, so match the option itself first
                selected: (this.props.selectedItems || []).find(
                  item => item === value || display(item) === display(value)
                )
              },
              this.props.customClasses?.listItem
            )}
            key={`${display(value)}_${i}`}
            onMouseDown={e => this._onClick(value, e)}
            onClick={e => this._onClick(value, e)}
          >
            <CustomListItemComponent value={value} displayOption={display} />
          </div>
        ))}

        <DropdownFooterWrapper ref={this.loadingRef} />
      </DropdownListWrapper>
    );
  }
}
