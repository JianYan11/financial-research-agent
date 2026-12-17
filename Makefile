# Common commands. Run them from the project root.

.PHONY: install sim sim-llm dev test build

install:            ## install Python and JavaScript packages
	pip install -e "backend[dev,llm]"
	cd frontend && npm install

sim:                ## run the simulation and save it for the web app
	cd backend && python -m sim.run --out ../frontend/public/runs/latest.json

sim-llm:            ## same, but an LLM reads the news first (once; answers saved in data/llm_cache)
	cd backend && python -m sim.run --llm --out ../frontend/public/runs/latest.json

dev:                ## start the web app at http://localhost:5173
	cd frontend && npm run dev

test:               ## run all tests
	cd backend && python -m pytest -q
	cd frontend && npm test && npx tsc -b

build:              ## build the web app into frontend/dist
	cd frontend && npm run build
