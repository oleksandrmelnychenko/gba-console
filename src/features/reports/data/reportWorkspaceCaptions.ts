import type { TranslateFunction } from '../../../shared/i18n/types'
import type {
  ReportDataset,
  ReportMeasurementGroup,
  ReportMeasurementItem,
  ReportRequestBody,
} from '../types'
import {
  constructorMeasureGroupCaption,
  constructorMeasureItemCaption,
  constructorProfile,
} from './constructorDesk'
import { CURRENT_VPARIVANIE_NOTICE } from './currentVparivanie'
import { SINGLE_SETTLEMENT_AXES } from './groupedSettlementPeriod'
import { nativeReportMeasurementUnit } from './nativeReportProfiles'
import { readNumberPresentation, readValueSemantics, reportValueUnit } from './reportNumberPresentation'
import {
  getReportFieldLabel,
  measurementGroupCaption,
  nativeConstructorMeasureGroupLabel,
} from './reportOptions'
import {
  currencyNeutralMeasureLabel,
  isPresentationCurrencyMoneyMeasure,
  presentationCurrencyModeSupported,
  presentationCurrencySupported,
  readPresentationCurrency,
  requestPresentationCurrency,
} from './reportPresentationCurrency'

export const fixedAxesDescription: Partial<Record<number, string>> = {
  41: SINGLE_SETTLEMENT_AXES,
  40: 'Організація → Каса / рахунок (усі валюти) → Каса / рахунок → Валюта або Каса / рахунок (усі валюти) → Тип рахунку → Організація. Початковий залишок, надходження, видаток і кінцевий залишок у валюті рахунку.',
  39: `Товар → сім атрибутів. Колонки: Остатки, Продажи та Контрагенты; один показник «Результат». ${CURRENT_VPARIVANIE_NOTICE}`,
  15: 'Клас XYZ → Товар. Показники у стовпцях; структура цього звіту фіксована.',
  16: 'Клієнт → Договір. Показники у стовпцях; структура цього звіту фіксована.',
  17: 'Клієнт → Договір. Показники у стовпцях; структура цього звіту фіксована.',
  18: 'Клієнт → Договір. Показники у стовпцях; структура цього звіту фіксована.',
  19: 'Одна точна валютна пара і серія. Показники у стовпцях; підсумки не обчислюються.',
  20: 'Клієнт → Договір. Показники у стовпцях; структура цього звіту фіксована.',
  21: 'Валюта → Клієнт → Договір. Показники у стовпцях; структура цього звіту фіксована.',
  26: 'ABC-клас → Товар. Показники у стовпцях; структура цього звіту фіксована.',
}

export function setAllMeasurements(
  setter: (value: ReportMeasurementGroup[] | ((current: ReportMeasurementGroup[]) => ReportMeasurementGroup[])) => void,
  checked: boolean,
) {
  setter((current) =>
    current.map((group) => ({
      ...group,
      IsChecked: checked,
      SubList: group.SubList.map((item) => ({ ...item, IsChecked: checked })),
    })),
  )
}

export function measureCaptionFunctions(
  dataset: ReportDataset | undefined,
  request: ReportRequestBody | undefined,
  dataSource: number,
  t: TranslateFunction,
) {
  const useReportCurrency =
    !!request &&
    !!readPresentationCurrency(requestPresentationCurrency(request)) &&
    presentationCurrencySupported(dataset) &&
    presentationCurrencyModeSupported(request)

  const measurementLabel = (type: number | undefined, label: string) =>
    useReportCurrency && isPresentationCurrencyMoneyMeasure(type) ? currencyNeutralMeasureLabel(label) : label

  const measurementUnit = (type: number | undefined, label: string) => {
    const semantics = readValueSemantics(dataset?.Measurements.find((field) => field.Type === type)?.valueSemantics)
    const unit = semantics
      ? reportValueUnit(semantics, readNumberPresentation(request?.numberPresentation))
      : nativeReportMeasurementUnit(dataSource, label, type) ?? t('Без поділу за ПДВ')
    return measurementLabel(type, unit)
  }

  const groupCaption = (group: ReportMeasurementGroup) => {
    const label = group.Label || nativeConstructorMeasureGroupLabel(dataSource, group.Name) || getReportFieldLabel(group.Name)
    return measurementGroupCaption(
      group.Name,
      useReportCurrency && group.SubList.every((item) => isPresentationCurrencyMoneyMeasure(item.Type))
        ? currencyNeutralMeasureLabel(label)
        : label,
    )
  }

  return { measurementLabel, measurementUnit, groupCaption }
}

export function constructorMeasureCaptions(
  dataset: ReportDataset | undefined,
  request: ReportRequestBody,
  dataSource: number,
  t: TranslateFunction,
) {
  const { measurementLabel, measurementUnit, groupCaption } = measureCaptionFunctions(dataset, request, dataSource, t)
  const fullItem = (item: ReportMeasurementItem) => measurementLabel(item.Type, item.Label || getReportFieldLabel(item.Name))
  const groupLabel = (group: ReportMeasurementGroup) => constructorMeasureGroupCaption(request, group, groupCaption(group))
  const itemLabel = (group: ReportMeasurementGroup, item: ReportMeasurementItem) => {
    const caption = constructorMeasureItemCaption(request, group, item)
    if (caption) return caption
    if (group.SubList.length === 1) return groupLabel(group)
    return item.Name.endsWith('WithoutVAT')
      ? 'Без ПДВ'
      : item.Name.endsWith('WithVAT')
        ? 'З ПДВ'
        : item.Name.endsWith('VAT')
          ? 'ПДВ'
          : fullItem(item)
  }
  const itemAccessibleLabel = (group: ReportMeasurementGroup, item: ReportMeasurementItem) => {
    const caption = constructorMeasureItemCaption(request, group, item)
    if (caption) return `${groupLabel(group)}, ${caption}`
    return constructorProfile(request) && group.SubList.length === 1 ? groupLabel(group) : fullItem(item)
  }
  const leafHint = (group: ReportMeasurementGroup) =>
    measurementUnit(group.SubList[0]?.Type, group.SubList[0] ? fullItem(group.SubList[0]) : '')

  return { groupLabel, itemLabel, itemAccessibleLabel, leafHint }
}
