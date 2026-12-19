import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { GhinClient } from '@spicygolf/ghin'
import { z } from 'zod'

// stdout carries the MCP protocol, so all logging must go to stderr.

const envFile = fileURLToPath(new URL('.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

const { GHIN_USERNAME, GHIN_PASSWORD, GHIN_NUMBER } = process.env
if (!GHIN_USERNAME || !GHIN_PASSWORD) {
  console.error('GHIN_USERNAME and GHIN_PASSWORD must be set in .env or the environment.')
  process.exit(1)
}

const ghin = new GhinClient({
  username: GHIN_USERNAME,
  password: GHIN_PASSWORD,
  onDegraded: ({ entity, dropped, total }) =>
    console.error(`GHIN ${entity}: ${dropped} of ${total} rows failed validation`),
})

const server = new McpServer({ name: 'ghin', version: '1.0.0' })

const text = (value) => ({ content: [{ type: 'text', text: value }] })
const failure = (message) => ({ ...text(message), isError: true })

/** Register a read-only tool whose handler returns the client's Result. */
function tool(name, description, inputSchema, handler) {
  server.registerTool(
    name,
    { description, inputSchema, annotations: { readOnlyHint: true, openWorldHint: true } },
    async (args) => {
      const result = await handler(args)
      if (result.isErr()) {
        const { code, statusCode, message, cause } = result.error
        const status = statusCode ? ` (HTTP ${statusCode})` : ''
        // GHIN's own explanation of a rejected request is in the cause.
        const detail = cause?.message ? ` ${cause.message.slice(0, 500)}` : ''
        return failure(`${code}${status}: ${message.slice(0, 1000)}${detail}`)
      }
      return text(result.value === undefined ? 'No matching golfer found.' : JSON.stringify(result.value))
    },
  )
}

const id = z.number().int().positive()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
const courseCountry = z.string().describe('ISO alpha-3 country code, e.g. USA')
const courseState = z.string().describe('Country-prefixed state code, e.g. US-OH')
const teeSetSide = z.enum(['All 18', 'F9', 'B9'])

const defaultGhin = GHIN_NUMBER ? id.parse(Number(GHIN_NUMBER)) : undefined
const ghinNumber = defaultGhin
  ? id.default(defaultGhin).describe("GHIN number. Defaults to the user's own.")
  : id.describe('GHIN number')

tool(
  'get_golfer',
  'Get a golfer by GHIN number: Handicap Index, low index, club, and membership status. A null handicap_index means no established index.',
  { ghin_number: ghinNumber },
  ({ ghin_number }) => ghin.golfers.getOne(ghin_number),
)

tool(
  'get_golfers',
  'Look up many golfers by GHIN number in one batch. Numbers with no match are listed in "missing".',
  { ghin_numbers: z.array(id).min(1).max(500) },
  ({ ghin_numbers }) => ghin.golfers.getMany(ghin_numbers, { status: null }),
)

tool(
  'search_golfers',
  'Search golfers by name and location. A golfer may appear once per club. Use this to find a GHIN number.',
  {
    last_name: z.string().min(1),
    first_name: z.string().min(1).optional(),
    state: z.string().optional().describe('Two-letter state code, e.g. OH'),
    country: z.string().optional().describe('Country code. Defaults to USA when no state is given.'),
    status: z.enum(['Active', 'Inactive']).default('Active'),
    page: id.default(1),
    per_page: id.max(100).default(25),
  },
  // GHIN rejects a name search that has neither a state nor a country.
  ({ country, ...args }) => ghin.golfers.search({ ...args, country: country ?? (args.state ? undefined : 'USA') }),
)

tool(
  'get_scores',
  "Get a golfer's posted scores and scoring statistics, optionally filtered by date or course.",
  {
    ghin_number: ghinNumber,
    from_date_played: date.optional(),
    to_date_played: date.optional(),
    course_id: id.optional(),
    limit: id.max(100).default(20),
    offset: z.number().int().min(0).default(0),
  },
  ({ ghin_number, ...request }) => ghin.golfers.getScores(ghin_number, request),
)

tool(
  'search_courses',
  'Search golf courses. Provide a name, a facility_id, or both country and state.',
  {
    name: z.string().min(1).optional(),
    country: courseCountry.optional(),
    state: courseState.optional(),
    facility_id: id.optional(),
  },
  (args) => ghin.courses.search(args),
)

tool(
  'get_course_details',
  'Get a course with its tee sets, ratings, slopes, and hole details. Tee set IDs here feed the handicap tools.',
  {
    course_id: id,
    gender: z.enum(['M', 'F']).optional(),
    number_of_holes: z.union([z.literal(9), z.literal(18)]).optional(),
  },
  (args) => ghin.courses.getDetails(args),
)

tool(
  'get_tee_set_rating',
  'Get rating, slope, and hole details for one tee set.',
  { tee_set_rating_id: id },
  (args) => ghin.courses.getTeeSetRating(args),
)

tool(
  'get_course_countries',
  'List the countries and states, with codes, accepted by course and facility search.',
  {},
  () => ghin.courses.getCountries(),
)

tool(
  'search_facilities',
  'Search golf facilities and the courses they contain. Provide at least one filter.',
  {
    name: z.string().min(1).optional(),
    country: courseCountry.optional(),
    state: courseState.optional(),
    facility_id: id.optional(),
  },
  (args) => ghin.facilities.search(args),
)

tool(
  'get_course_handicap',
  "Get a golfer's course handicap for a tee set on a given date.",
  {
    ghin_number: ghinNumber,
    course_id: id,
    tee_set_id: id,
    tee_set_side: teeSetSide.default('All 18'),
    gender: z.enum(['M', 'F']),
    played_at: date,
  },
  ({ ghin_number, ...request }) => ghin.handicaps.getCourseHandicaps({ ...request, golfer_id: ghin_number }),
)

tool(
  'get_playing_handicaps',
  'Get playing handicaps for a group of golfers, at each handicap allowance percentage. Golfers may play different tees.',
  {
    golfers: z
      .array(z.object({ ghin_number: id, tee_set_id: id, tee_set_side: teeSetSide.default('All 18') }))
      .min(1),
  },
  ({ golfers }) =>
    ghin.handicaps.getCoursePlayerHandicaps(golfers.map(({ ghin_number, ...golfer }) => ({ ...golfer, ghin: ghin_number }))),
)

await server.connect(new StdioServerTransport())
