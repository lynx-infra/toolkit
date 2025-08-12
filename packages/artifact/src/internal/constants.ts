import { readFileSync } from "fs"
import { join } from "path"
import * as core from "@actions/core"

const credentialsPath = process.env["TOS_CREDENTIALS_PATH"] || "/etc/tos-credentials"

/**
 * Get TOS credentials from environment variable or file
 * @param {string} key - the key of credentials
 * @returns {string | undefined}
 *  - returns value from environment variable if set.
 *  - returns value from file if it is not empty.
 *  - returns undefined when environment variable is not set AND 
 *      (credentials file does not exist (ENOENT) OR credentials file is empty).
 * @throws {Error} when reading credentials file fails with non-ENOENT error.
 */
function getCredentials(key: string): string | undefined {
    if (process.env[`TOS_${key}`]) {
        core.debug(`use TOS_${key} from environment variable.`)
        return process.env[`TOS_${key}`] as string
    }

    const credentialsFile = join(credentialsPath, `TOS_${key}`)
    try {
        const value = readFileSync(credentialsFile, "utf8").trim()
        if (!value) {
            core.warning(`a null value was read from the file: ${credentialsFile}`)
            return undefined
        }
        core.debug(`use TOS_${key} from file: ${credentialsFile}`)
        return value
    } catch (error: any) {
        if (error.code === 'ENOENT') {
            core.debug(`credentials file ${credentialsFile} not found`)
            return undefined
        } else {
            core.error(`an error occurred when reading credentials file ${credentialsFile}`, error)
            throw new Error(`Error loading credentials from file ${credentialsFile}: ${error.message}`)
        }
    }
}

export const bucketName = getCredentials('BUCKET_NAME')
export const repoName = process.env['GITHUB_REPOSITORY']
export const runId = process.env['GITHUB_RUN_ID']
export const endpoint = getCredentials('ENDPOINT')
export const region = getCredentials('REGION')
export const accesskey = getCredentials('ACCESS_KEY')
export const secretkey = getCredentials('SECRET_KEY')
export const defaultObjectKeyPrefix = `artifacts/${repoName}/${runId}`
