import resultSetRepo from './resultSetRepo.js';
import factories from '../../tests/factories/index.js';

describe('getResultSets', () => {
	it('returns published resultSets when given a valid tournId', async () => {
		//seeded tourn with resultSets
		const tournId = 29807;

		//Act
		var resultSets = await resultSetRepo.getResultSets({tournId});

		Object.entries(resultSets).forEach(([i, resultSet]) => {
			assert.strictEqual(resultSet.Event, undefined, `Result Set at index ${i} (id=${resultSet.id}) should not have event data`);
		});
	});
});

describe('getResultSet bracket cache', () => {

	// Builds an elim round of `debates` sections, two entries apiece, with
	// the given panel.bracket values (undefined leaves the column default).
	const buildElimRound = async (event, { name, label, type = 'elim', brackets }) => {
		const round = await factories.round.create({
			event: event.id,
			name,
			label,
			type,
			published: 1,
		});

		const entryIds = [];

		for (const [index, bracket] of brackets.entries()) {
			const panel = await factories.panel.create({
				round  : round.id,
				letter : String(index + 1),
				...(bracket === undefined ? {} : { bracket }),
			});

			for (const side of [1, 2]) {
				const entry = await factories.entry.create({
					event : event.id,
					code  : `${label} ${index + 1}${side === 1 ? 'A' : 'N'}`,
				});
				entryIds.push(entry.id);
				await factories.ballot.create({
					panel : panel.id,
					entry : entry.id,
					side,
				});
			}
		}

		return { round, entryIds };
	};

	const entriesIn = (round) => Object.values(round.Sections)
		.flatMap((section) => Object.values(section.Entries).map((entry) => entry.id));

	it('keeps every section when panels have no bracket number set', async () => {
		const event = await factories.event.create({ type: 'debate' });

		const quarters = await buildElimRound(event, {
			name: 7, label: 'Quarters', brackets: [undefined, undefined, undefined, undefined],
		});
		const semis = await buildElimRound(event, {
			name: 8, label: 'Semis', brackets: [0, 0],
		});

		const resultSet = await factories.resultSet.create({
			event     : event.id,
			tag       : 'bracket',
			label     : 'Bracket',
			published : 1,
		});

		const [result] = await resultSetRepo.getResultSet({ resultSetId: resultSet.id });

		const rounds = Object.values(result.rounds);
		const quarterRound = rounds.find((round) => round.label === 'Quarters');
		const semiRound = rounds.find((round) => round.label === 'Semis');

		assert.strictEqual(Object.keys(quarterRound.Sections).length, 4, 'quarters should have 4 sections');
		assert.strictEqual(Object.keys(semiRound.Sections).length, 2, 'semis should have 2 sections');
		assert.sameMembers(entriesIn(quarterRound), quarters.entryIds);
		assert.sameMembers(entriesIn(semiRound), semis.entryIds);
	});

	it('orders sections by bracket position and keeps the bracket number', async () => {
		const event = await factories.event.create({ type: 'debate' });

		await buildElimRound(event, {
			name: 7, label: 'Quarters', brackets: [3, 1, 4, 2],
		});

		const resultSet = await factories.resultSet.create({
			event     : event.id,
			tag       : 'bracket',
			label     : 'Bracket',
			published : 1,
		});

		const [result] = await resultSetRepo.getResultSet({ resultSetId: resultSet.id });
		const [quarterRound] = Object.values(result.rounds);
		const sections = Object.values(quarterRound.Sections)
			.sort((a, b) => a.order - b.order);

		assert.deepEqual(sections.map((section) => section.bracket), [1, 2, 3, 4]);
		assert.lengthOf(entriesIn(quarterRound), 8);
	});

	it('serves the same full bracket from the cache on a second read', async () => {
		const event = await factories.event.create({ type: 'debate' });

		const quarters = await buildElimRound(event, {
			name: 7, label: 'Quarters', brackets: [0, 0, 0, 0],
		});

		const resultSet = await factories.resultSet.create({
			event     : event.id,
			tag       : 'bracket',
			label     : 'Bracket',
			published : 1,
		});

		await resultSetRepo.getResultSet({ resultSetId: resultSet.id });
		const [cached] = await resultSetRepo.getResultSet({ resultSetId: resultSet.id });
		const [quarterRound] = Object.values(cached.rounds);

		assert.sameMembers(entriesIn(quarterRound), quarters.entryIds);
	});
});
