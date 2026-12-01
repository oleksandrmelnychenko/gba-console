const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'

type EntityIdentity = {
  Id?: number
  NetUid?: string | null
}

export function isEmptyOrLocalNetUid(netUid?: string | null): boolean {
  return !netUid || netUid === EMPTY_GUID || netUid.startsWith('local-')
}

export function isLocalAdvanceReportEntity(entity: EntityIdentity | null | undefined): boolean {
  return !entity?.Id && isEmptyOrLocalNetUid(entity?.NetUid)
}

export function canRemoveAdvanceReportConsumableRow(
  isDone: boolean,
  entry: EntityIdentity | null | undefined,
  consumablesOrder: EntityIdentity | null | undefined,
  item: EntityIdentity | null | undefined,
): boolean {
  return (
    !isDone ||
    isLocalAdvanceReportEntity(entry) ||
    isLocalAdvanceReportEntity(consumablesOrder) ||
    isLocalAdvanceReportEntity(item)
  )
}

export function canRemoveAdvanceReportFuelRow(
  isDone: boolean,
  fueling: EntityIdentity | null | undefined,
): boolean {
  return !isDone || isLocalAdvanceReportEntity(fueling)
}
