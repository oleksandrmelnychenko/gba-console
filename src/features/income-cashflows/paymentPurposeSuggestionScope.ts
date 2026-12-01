type PaymentPurposeSuggestionScopeParams = {
  clientAgreementNetId?: string
  clientNetId?: string
  counterpartySearch: string
  selectedClientAliases?: string[]
  selectedClientName: string
}

export function getPaymentPurposeSuggestionScope({
  clientAgreementNetId,
  clientNetId,
  counterpartySearch,
  selectedClientAliases = [],
  selectedClientName,
}: PaymentPurposeSuggestionScopeParams) {
  const normalizedSearch = counterpartySearch.trim()
  const candidateNames = [selectedClientName, ...selectedClientAliases]
    .map((name) => name.trim())
    .filter(Boolean)

  if (
    !clientAgreementNetId ||
    !clientNetId ||
    !normalizedSearch ||
    !candidateNames.includes(normalizedSearch)
  ) {
    return {}
  }

  return { clientAgreementNetId, clientNetId }
}
