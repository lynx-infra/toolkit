import {promises as fs, createReadStream} from 'fs'
import * as core from '@actions/core'
import * as path from 'path'
import unzip from 'unzip-stream'
import {
  Artifact,
  DownloadArtifactOptions,
  DownloadArtifactResponse,
  FindOptions
} from '../shared/interfaces'
import {getGitHubWorkspaceDir} from '../shared/config'
import {ArtifactNotFoundError} from '../shared/errors'
import {createObjectStorageClient, handleError} from '../shared/tos-client'
import {bucketName, defaultObjectKeyPrefix} from '../constants'
import {DefaultArtifactClient} from '../volc-client'

async function exists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false
    } else {
      throw error
    }
  }
}

export async function downloadArtifactPublic(
  repositoryOwner: string,
  repositoryName: string,
  workflowRunId: number,
  options?: DownloadArtifactOptions & FindOptions
): Promise<DownloadArtifactResponse> {
  const downloadPath = await resolveOrCreateDirectory(options?.path)

  const prefix = `artifacts/${repositoryOwner}/${repositoryName}/${workflowRunId}`
  await downloadArtifactFromTOS(downloadPath, prefix, options)

  return {downloadPath}
}

export async function downloadArtifactInternal(
  options?: DownloadArtifactOptions
): Promise<DownloadArtifactResponse> {
  const downloadPath = await resolveOrCreateDirectory(options?.path)

  await downloadArtifactFromTOS(downloadPath, defaultObjectKeyPrefix, options)

  return {downloadPath}
}

async function downloadArtifactFromTOS(
  downloadPath: string,
  prefix: string,
  options?: DownloadArtifactOptions & FindOptions
): Promise<void> {
  const artifactClient = new DefaultArtifactClient()
  const tosClient = await createObjectStorageClient()

  let artifacts: Artifact[] = []
  if (options?.artifactName) {
    const response = await artifactClient.getArtifact(
      options.artifactName,
      options
    )
    artifacts = [response.artifact]
  } else {
    artifacts = (await artifactClient.listArtifacts(options)).artifacts
  }

  if (artifacts.length === 0) {
    throw new ArtifactNotFoundError(
      `No artifacts found for name: ${options?.artifactName}`
    )
  }

  if (artifacts.length > 1) {
    core.warning('Multiple artifacts found, defaulting to first.')
  }

  try {
    core.info(`Starting download of artifact to: ${downloadPath}`)

    const fileName = `${artifacts[0].name}.zip`
    const objectKey = `${prefix}/${fileName}`
    const filePath = path.join(downloadPath, fileName)
    await tosClient.getObjectToFile({
      bucket: bucketName,
      key: objectKey,
      filePath
    })
    // TODO: delete zip file after extraction
    createReadStream(filePath).pipe(unzip.Extract({path: downloadPath}))
    core.info(`Artifact download completed successfully.`)
  } catch (error) {
    handleError(error)
    throw new Error(`Unable to download and extract artifact: ${error.message}`)
  }
}

async function resolveOrCreateDirectory(
  downloadPath = getGitHubWorkspaceDir()
): Promise<string> {
  if (!(await exists(downloadPath))) {
    core.debug(
      `Artifact destination folder does not exist, creating: ${downloadPath}`
    )
    await fs.mkdir(downloadPath, {recursive: true})
  } else {
    core.debug(`Artifact destination folder already exists: ${downloadPath}`)
  }

  return downloadPath
}
