# GHIN MCP Server

An [MCP](https://modelcontextprotocol.io) server that lets Claude look up golf handicaps, scores, and courses from GHIN (the Golf Handicap and Information Network). It wraps the unofficial [`@spicygolf/ghin`](https://www.npmjs.com/package/@spicygolf/ghin) package.

All tools are read-only. The server cannot post scores or change anything in GHIN.

## Requirements

- Node.js 20.12 or later
- A GHIN account

## Setup

1. Install dependencies:

   ```shell
   npm install
   ```

2. Copy `.env.example` to `.env` and fill it in:

   | Variable | Required | Description |
   |---|---|---|
   | `GHIN_USERNAME` | Yes | GHIN login email or GHIN number |
   | `GHIN_PASSWORD` | Yes | GHIN password |
   | `GHIN_NUMBER` | No | Your own GHIN number, used when a tool is called without one |

   Put single quotes around values that contain `#` or spaces. Variables already set in the environment take precedence over `.env`.

3. Connect a client, as described below.

## Connecting a client

Replace `C:/path/to/GHIN MCP` with the location of this folder. If you move the folder later, update the path.

### Claude Desktop

Open Settings → Developer → Edit Config and add `ghin` under `mcpServers`, keeping any servers already there:

```json
{
  "mcpServers": {
    "ghin": {
      "command": "node",
      "args": ["C:/path/to/GHIN MCP/server.js"]
    }
  }
}
```

Then quit Claude Desktop completely (from the system tray on Windows) and reopen it.

### Claude Code

The included `.mcp.json` registers the server for this folder. It contains an absolute path, so update it if the folder is somewhere else. Claude Code asks you to approve the server the first time.

To make it available from any folder:

```shell
claude mcp add --scope user ghin -- node "C:/path/to/GHIN MCP/server.js"
```

## Example prompts

- What's my handicap?
- Show my golf handicap history
- Show my summary of my golf stats
- Show my last 10 scores.
- Find Jane Smith in Ohio and show her recent scores.
- What's my course handicap at Pebble Beach from each set of tees?

"My" questions need `GHIN_NUMBER` to be set.

## Tools

| Tool | Description | Required inputs |
|---|---|---|
| `get_golfer` | Handicap Index, low index, club, and status for one golfer | `ghin_number`* |
| `get_golfers` | The same for up to 500 golfers at once | `ghin_numbers` |
| `search_golfers` | Find golfers by name and location | `last_name` |
| `get_scores` | Posted scores and statistics, with date and course filters | `ghin_number`* |
| `search_courses` | Find courses | `name`, `facility_id`, or `country` and `state` |
| `get_course_details` | Tee sets, ratings, slopes, and holes for a course | `course_id` |
| `get_tee_set_rating` | Rating, slope, and holes for one tee set | `tee_set_rating_id` |
| `search_facilities` | Find facilities and their courses | At least one of `name`, `country`, `state`, `facility_id` |
| `get_course_countries` | Country and state codes used by the searches | None |
| `get_course_handicap` | A golfer's course handicap for a tee set and date | `ghin_number`*, `course_id`, `tee_set_id`, `gender`, `played_at` |
| `get_playing_handicaps` | Playing handicaps for a group, at each allowance percentage | `golfers` (each with `ghin_number` and `tee_set_id`) |

\* Optional when `GHIN_NUMBER` is set.

Input formats:

- Dates are `YYYY-MM-DD`.
- Course and facility searches use state codes like `US-OH`. Golfer searches use `OH`.
- `search_golfers` defaults to active golfers, and to the USA when no state or country is given.

## Troubleshooting

| Problem | What to do |
|---|---|
| `GHIN_USERNAME and GHIN_PASSWORD must be set` | Check that `.env` is in the same folder as `server.js` and has both values. |
| `AUTHENTICATION_ERROR` | Check the login in `.env`, then restart the client. |
| `RATE_LIMIT_ERROR` | Wait and try again. Use `get_golfers` instead of many `get_golfer` calls. |
| `VALIDATION_ERROR` | An input was invalid, or GHIN changed its response format. If it persists, check for a newer `@spicygolf/ghin`. |
| Server doesn't appear in the client | Run `npm start` in this folder. A working server prints nothing and waits for input; press Ctrl+C to stop it. |

Changes to `.env` or `server.js` take effect after the client restarts.

## Security and terms of use

- `.env` holds your password in plain text. It is listed in `.gitignore`; don't commit or share it.
- Results can include other golfers' personal information, and they are sent to the AI client you connect.
- This project is not affiliated with or endorsed by the USGA or GHIN. Confirm that your use is permitted under the USGA's terms; see [the package's API access notes](https://github.com/boorad/ghin#api-access).
