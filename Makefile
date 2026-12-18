# Common commands. Run them from the project root.

.PHONY: install sim sim-llm whatif runs live dev test build demo tune

install:            ## install Python and JavaScript packages
	pip install -e "backend[dev,llm,server]"
	cd frontend && npm install

sim:                ## run the simulation (30 seeds for the range) and save it for the web app
	cd backend && python -m sim.run --out ../frontend/public/runs/latest.json

sim-llm:            ## same, but an LLM reads the news first (once; answers saved in data/llm_cache)
	cd backend && python -m sim.run --llm --out ../frontend/public/runs/llm.json

whatif:             ## make the ready-made "what if" runs (data/whatif.json)
	cd backend && python -m sim.whatif

runs: sim whatif    ## make every saved run the website shows (uses saved LLM answers, no key needed)
	cd backend && python -m sim.run --llm --offline --out ../frontend/public/runs/llm.json

tune:               ## search for model settings that follow the real price (a few minutes)
	cd backend && python -m sim.tune

live:               ## live mode: Python server on http://localhost:8000 (run `make dev` too, open /?live=1)
	cd backend && uvicorn api.server:app --port 8000

dev:                ## start the web app at http://localhost:5173
	cd frontend && npm run dev

demo: build         ## one command demo: build the app and serve it with live mode at http://localhost:8000
	cd backend && uvicorn api.server:app --port 8000

test:               ## run all tests
	cd backend && python -m pytest -q
	cd frontend && npm test && npx tsc -b

build:              ## build the web app into frontend/dist
	cd frontend && npm run build
