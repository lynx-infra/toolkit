import artifact from '../src/artifact'
import {ArtifactNotFoundError} from '../src/internal/shared/errors'
import {createObjectStorageClient} from '../src/internal/shared/tos-client'

jest.mock('../src/internal/constants', () => ({
  bucketName: 'test',
  defaultObjectKeyPrefix: 'artifacts/owner/consumer/12345'
}))
jest.mock('../src/internal/shared/tos-client')
jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  createReadStream: () => ({pipe: jest.fn()})
}))
jest.mock('unzip-stream', () => ({Extract: jest.fn()}))

const findBy = {
  repositoryOwner: 'owner',
  repositoryName: 'producer',
  workflowRunId: 42,
  token: ''
}
const producer = 'artifacts/owner/producer/42'
const consumer = 'artifacts/owner/consumer/12345'
const headObject = jest.fn()
const listObjectsType2 = jest.fn()
const getObjectToFile = jest.fn()

beforeEach(() => {
  const createClient = createObjectStorageClient as jest.Mock
  createClient.mockResolvedValue({
    headObject,
    listObjectsType2,
    getObjectToFile
  })
})

it.each([
  ['producer', {findBy}, producer],
  ['current', {}, consumer]
] as const)(
  'looks up and downloads a named artifact in the %s run',
  async (_, options, prefix) => {
    const key = `${prefix}/report.zip`
    headObject.mockImplementation(async request => {
      if (request.key !== key) throw new Error('wrong run')
      return {'content-length': '100'}
    })
    await expect(
      artifact.downloadArtifact(0, {
        ...options,
        path: __dirname,
        artifactName: 'report'
      })
    ).resolves.toEqual({downloadPath: __dirname})
    expect(getObjectToFile).toHaveBeenCalledWith(expect.objectContaining({key}))
  }
)

it('does not fall back to the consumer when the producer artifact is absent', async () => {
  headObject.mockRejectedValue(new Error('not found'))
  await expect(
    artifact.downloadArtifact(0, {
      findBy,
      path: __dirname,
      artifactName: 'missing'
    })
  ).rejects.toThrow(ArtifactNotFoundError)
  expect(headObject).toHaveBeenCalledWith({
    bucket: 'test',
    key: `${producer}/missing.zip`
  })
  expect(getObjectToFile).not.toHaveBeenCalled()
})

it('lists only the producer directory and extracts names relative to it', async () => {
  const key = `${producer}/report.zip`
  listObjectsType2.mockResolvedValue({
    data: {Contents: [{Key: key, Size: 100}]}
  })
  await expect(
    artifact.downloadArtifact(0, {findBy, path: __dirname})
  ).resolves.toEqual({downloadPath: __dirname})
  expect(listObjectsType2).toHaveBeenCalledWith(
    expect.objectContaining({prefix: `${producer}/`})
  )
  expect(getObjectToFile).toHaveBeenCalledWith(expect.objectContaining({key}))
})
