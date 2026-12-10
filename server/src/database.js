import mysql from 'mysql2/promise';

export class GameDatabase {
  constructor() {
    this.pool = process.env.MYSQL_URL ? mysql.createPool(process.env.MYSQL_URL) : null;
  }
  async init() {
    if (!this.pool) {
      console.warn('MYSQL_URL não configurada: partidas serão mantidas apenas na memória.');
      return [];
    }
    await this.pool.execute(`CREATE TABLE IF NOT EXISTS game_rooms (
      code VARCHAR(8) PRIMARY KEY,
      status VARCHAR(20) NOT NULL,
      state JSON NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    const [rows] = await this.pool.query('SELECT state FROM game_rooms');
    return rows.map(row => typeof row.state === 'string' ? JSON.parse(row.state) : row.state);
  }
  async saveAll(rooms) {
    if (!this.pool) return;
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const room of rooms) {
        const state = JSON.stringify(room);
        await connection.execute(
          `INSERT INTO game_rooms (code, status, state) VALUES (?, ?, CAST(? AS JSON))
           ON DUPLICATE KEY UPDATE status=VALUES(status), state=VALUES(state)`,
          [room.code, room.status, state]
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
  async close() { if (this.pool) await this.pool.end(); }
}
