import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableIndex,
  TableUnique,
} from 'typeorm';

export class SoftDeletePlayer1796698800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasColumn('player', 'deletedAt'))) {
      await queryRunner.addColumn(
        'player',
        new TableColumn({
          name: 'deletedAt',
          type: 'timestamp',
          isNullable: true,
        }),
      );
    }

    const table = await queryRunner.getTable('player');
    const groupNameUnique = table?.uniques.find(
      (unique) =>
        unique.columnNames.length === 2 &&
        unique.columnNames.includes('groupId') &&
        unique.columnNames.includes('name'),
    );
    if (groupNameUnique) {
      await queryRunner.dropUniqueConstraint('player', groupNameUnique);
    }

    const refreshedTable = await queryRunner.getTable('player');
    if (
      !refreshedTable?.indices.some(
        (index) => index.name === 'IDX_player_active_group_name',
      )
    ) {
      await queryRunner.createIndex(
        'player',
        new TableIndex({
          name: 'IDX_player_active_group_name',
          columnNames: ['groupId', 'name'],
          isUnique: true,
          where: '"deletedAt" IS NULL',
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('player');
    const activeNameIndex = table?.indices.find(
      (index) => index.name === 'IDX_player_active_group_name',
    );
    if (activeNameIndex) {
      await queryRunner.dropIndex('player', activeNameIndex);
    }
    if (
      !table?.uniques.some(
        (unique) =>
          unique.columnNames.length === 2 &&
          unique.columnNames.includes('groupId') &&
          unique.columnNames.includes('name'),
      )
    ) {
      await queryRunner.createUniqueConstraint(
        'player',
        new TableUnique({ columnNames: ['groupId', 'name'] }),
      );
    }
    if (await queryRunner.hasColumn('player', 'deletedAt')) {
      await queryRunner.dropColumn('player', 'deletedAt');
    }
  }
}
