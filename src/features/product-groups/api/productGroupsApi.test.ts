import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import {
  createProductGroup,
  getProductGroupCreateRootGroups,
  getProductGroupDetailsRootGroups,
  getProductGroupProducts,
  getProductGroupWithRoot,
  getProductSubGroups,
  getRedirectedProductByNetId,
  updateProductGroup,
} from './productGroupsApi'
import {
  discardPendingProductGroupCreateOperation,
  ProductGroupCreateOperationStorageError,
  ProductGroupCreateRetryConflictError,
  readPendingProductGroupCreateOperation,
} from './productGroupCreateOperation'
import type { ProductGroup } from '../types'

vi.mock('../../../shared/api/apiClient', () => ({
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)

describe('productGroupsApi permission-scoped route contract', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    apiRequestMock.mockResolvedValue(null)
  })

  it('uses separate create and detail hydration routes', async () => {
    await getProductGroupCreateRootGroups()
    await getProductGroupWithRoot('group-1')
    await getProductGroupDetailsRootGroups('group-1')
    await getProductSubGroups({
      limit: 15,
      netId: 'group-1',
      offset: 0,
      value: 'child',
    })
    await getProductGroupProducts({
      limit: 25,
      netId: 'group-1',
      offset: 5,
      value: 'brake',
    })

    expect(apiRequestMock.mock.calls.map(([path]) => path)).toEqual([
      '/products/groups/page/create/root/groups/get',
      '/products/groups/page/details/get',
      '/products/groups/page/details/root/groups/get',
      '/products/groups/page/details/sub/groups/get',
      '/products/groups/page/details/products/get',
    ])
    expect(apiRequestMock.mock.calls[1][1]?.query).toEqual({ netId: 'group-1' })
    expect(apiRequestMock.mock.calls[3][1]?.query).toEqual({
      limit: 15,
      netId: 'group-1',
      offset: 0,
      value: 'child',
    })
  })

  it('uses the edit facade and the existing assortment detail boundary', async () => {
    const productGroup = createPayload()

    await updateProductGroup(productGroup)
    await getRedirectedProductByNetId('product-1')

    expect(apiRequestMock).toHaveBeenNthCalledWith(
      1,
      '/products/groups/page/details/edit',
      {
        method: 'POST',
        body: productGroup,
      },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      2,
      '/products/assortment/details',
      {
        query: {
          netId: 'product-1',
        },
      },
    )
  })
})

describe('productGroupsApi create retry safety', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'gba_console_session',
      JSON.stringify({
        userNetUid:
          '11111111-1111-4111-8111-111111111111',
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends one stable operation id in the header and query', async () => {
    apiRequestMock.mockResolvedValueOnce(createPayload())

    await createProductGroup(createPayload())

    const [path, request] = apiRequestMock.mock.calls[0]
    const operationNetUid = new Headers(request?.headers)
      .get('Idempotency-Key')

    expect(operationNetUid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )
    expect(path).toBe('/products/groups/page/new')
    expect(request).toEqual(expect.objectContaining({
      method: 'POST',
      query: {
        operationNetUid,
      },
      body: expect.objectContaining({
        IsActive: true,
      }),
    }))
    expect(getPendingKeys()).toHaveLength(0)
  })

  it('reuses the operation id after an unknown outcome', async () => {
    apiRequestMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error('timeout'),
          { status: 504 },
        ),
      )
      .mockResolvedValueOnce(createPayload())

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toThrow('timeout')
    await createProductGroup(createPayload())

    expect(getOperationId(0)).toBe(getOperationId(1))
    expect(getPendingKeys()).toHaveLength(0)
  })

  it('fails closed when the request changes after an unknown outcome', async () => {
    apiRequestMock.mockRejectedValueOnce(
      Object.assign(
        new Error('network'),
        { status: 0 },
      ),
    )

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toThrow('network')
    await expect(
      createProductGroup({
        ...createPayload(),
        Name: 'Changed',
      }),
    ).rejects.toBeInstanceOf(
      ProductGroupCreateRetryConflictError,
    )

    expect(apiRequestMock).toHaveBeenCalledTimes(1)
    expect(getPendingKeys()).toHaveLength(1)
  })

  it('clears a definitive client failure before a new attempt', async () => {
    apiRequestMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error('invalid'),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(createPayload())

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toThrow('invalid')
    await createProductGroup({
      ...createPayload(),
      Name: 'Another group',
    })

    expect(getOperationId(0)).not.toBe(getOperationId(1))
    expect(getPendingKeys()).toHaveLength(0)
  })

  it('retains the operation when a client error reports an unknown outcome', async () => {
    apiRequestMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error('unknown'),
          {
            status: 409,
            headers: {
              'X-ProductGroup-Create-Ledger-State': 'unknown',
            },
          },
        ),
      )
      .mockResolvedValueOnce(createPayload())

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toThrow('unknown')
    await createProductGroup(createPayload())

    expect(getOperationId(0)).toBe(getOperationId(1))
    expect(getPendingKeys()).toHaveLength(0)
  })

  it('retains the operation after an HTTP request timeout', async () => {
    apiRequestMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error('request timeout'),
          { status: 408 },
        ),
      )
      .mockResolvedValueOnce(createPayload())

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toThrow('request timeout')
    await createProductGroup(createPayload())

    expect(getOperationId(0)).toBe(getOperationId(1))
  })

  it('fails closed when no secure operation-id source is available', async () => {
    vi.stubGlobal('crypto', undefined)

    await expect(
      createProductGroup(createPayload()),
    ).rejects.toBeInstanceOf(
      ProductGroupCreateOperationStorageError,
    )

    expect(apiRequestMock).not.toHaveBeenCalled()
    expect(getPendingKeys()).toHaveLength(0)
  })

  it('treats relation ordering as the same request', async () => {
    const first = createPayload()
    first.RootProductGroups = [
      rootRelation(22),
      rootRelation(11),
    ]
    const retry = createPayload()
    retry.RootProductGroups = [
      rootRelation(11),
      rootRelation(22),
    ]
    apiRequestMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error('timeout'),
          { status: 504 },
        ),
      )
      .mockResolvedValueOnce(retry)

    await expect(
      createProductGroup(first),
    ).rejects.toThrow('timeout')
    await createProductGroup(retry)

    expect(getOperationId(0)).toBe(getOperationId(1))
  })

  it('ignores volatile RootProductGroup metadata and supports discarding a stale failed attempt', async () => {
    const first = createPayload()
    first.RootProductGroups = [{
      RootProductGroup: {
        Id: 11,
        Name: 'Гальма',
        NetUid: '00000011-2222-4222-8222-222222222222',
        TotalProduct: 42,
      },
      RootProductGroupId: 11,
    }]
    const refreshedParentRetry = createPayload()
    refreshedParentRetry.RootProductGroups = [{
      RootProductGroup: {
        Id: 11,
        Name: 'Гальма (оновлено)',
        NetUid: '00000011-2222-4222-8222-222222222222',
        TotalProduct: 43,
      },
      RootProductGroupId: 11,
    }]

    apiRequestMock
      .mockRejectedValueOnce(Object.assign(new Error('bad gateway'), { status: 502 }))
      .mockRejectedValueOnce(Object.assign(new Error('still down'), { status: 502 }))
      .mockResolvedValueOnce(createPayload())

    await expect(createProductGroup(first)).rejects.toThrow('bad gateway')
    expect(readPendingProductGroupCreateOperation()?.draft).toMatchObject({
      Name: 'Brakes',
      RootNetUid: '00000011-2222-4222-8222-222222222222',
    })

    await expect(createProductGroup(refreshedParentRetry)).rejects.toThrow('still down')
    expect(getOperationId(0)).toBe(getOperationId(1))

    discardPendingProductGroupCreateOperation()
    expect(readPendingProductGroupCreateOperation()).toBeNull()

    await createProductGroup({ ...createPayload(), Name: 'New group after discard' })
    expect(getOperationId(2)).not.toBe(getOperationId(0))
  })
})

function createPayload(): ProductGroup {
  return {
    Description: 'Brake parts',
    FullName: 'Brake system',
    Name: 'Brakes',
    RootProductGroups: [],
    SubProductGroups: [],
  }
}

function rootRelation(id: number) {
  return {
    RootProductGroup: {
      Id: id,
      NetUid: `${String(id).padStart(8, '0')}-2222-4222-8222-222222222222`,
    },
    RootProductGroupId: id,
  }
}

function getOperationId(callIndex: number): string | null {
  return new Headers(
    apiRequestMock.mock.calls[callIndex][1]?.headers,
  ).get('Idempotency-Key')
}

function getPendingKeys(): string[] {
  return Array.from(
    { length: localStorage.length },
    (_, index) => localStorage.key(index) || '',
  ).filter((key) =>
    key.startsWith('gba:product-groups:create:v1:'),
  )
}
