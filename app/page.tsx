'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

const BOARD_WIDTH = 10;
const BOARD_HEIGHT = 20;
const BLOCK_SIZE = 30;

type TetrominoType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
type GameMode = 'classic' | 'time-attack' | 'zen' | 'ai-assist';

interface Position {
  x: number;
  y: number;
}

interface Tetromino {
  shape: number[][];
  color: string;
  type: TetrominoType;
}

const TETROMINOS: Record<TetrominoType, Omit<Tetromino, 'type'>> = {
  I: {
    shape: [[1, 1, 1, 1]],
    color: '#00f0f0',
  },
  O: {
    shape: [
      [1, 1],
      [1, 1],
    ],
    color: '#f0f000',
  },
  T: {
    shape: [
      [0, 1, 0],
      [1, 1, 1],
    ],
    color: '#a000f0',
  },
  S: {
    shape: [
      [0, 1, 1],
      [1, 1, 0],
    ],
    color: '#00f000',
  },
  Z: {
    shape: [
      [1, 1, 0],
      [0, 1, 1],
    ],
    color: '#f00000',
  },
  J: {
    shape: [
      [1, 0, 0],
      [1, 1, 1],
    ],
    color: '#0000f0',
  },
  L: {
    shape: [
      [0, 0, 1],
      [1, 1, 1],
    ],
    color: '#f0a000',
  },
};

export default function TetrisGame() {
  const [board, setBoard] = useState<(string | null)[][]>(() =>
    Array(BOARD_HEIGHT).fill(null).map(() => Array(BOARD_WIDTH).fill(null))
  );
  const [currentPiece, setCurrentPiece] = useState<Tetromino | null>(null);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0 });
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [lines, setLines] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('classic');
  const [nextPieces, setNextPieces] = useState<Tetromino[]>([]);
  const [holdPiece, setHoldPiece] = useState<Tetromino | null>(null);
  const [canHold, setCanHold] = useState(true);
  const [combo, setCombo] = useState(0);
  const [ghostPosition, setGhostPosition] = useState<Position | null>(null);
  const [particles, setParticles] = useState<Array<{id: number, x: number, y: number, color: string}>>([]);
  const [timeLeft, setTimeLeft] = useState(120);
  const [aiSuggestion, setAiSuggestion] = useState<{x: number, rotation: number} | null>(null);

  const gameLoopRef = useRef<NodeJS.Timeout | null>(null);
  const particleIdRef = useRef(0);

  const createTetromino = useCallback((): Tetromino => {
    const types: TetrominoType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
    const type = types[Math.floor(Math.random() * types.length)];
    return { ...TETROMINOS[type], type };
  }, []);

  const rotatePiece = useCallback((piece: Tetromino): Tetromino => {
    const rotated = piece.shape[0].map((_, i) =>
      piece.shape.map(row => row[i]).reverse()
    );
    return { ...piece, shape: rotated };
  }, []);

  const checkCollision = useCallback((
    piece: Tetromino,
    pos: Position,
    boardState: (string | null)[][] = board
  ): boolean => {
    for (let y = 0; y < piece.shape.length; y++) {
      for (let x = 0; x < piece.shape[y].length; x++) {
        if (piece.shape[y][x]) {
          const newX = pos.x + x;
          const newY = pos.y + y;

          if (
            newX < 0 ||
            newX >= BOARD_WIDTH ||
            newY >= BOARD_HEIGHT ||
            (newY >= 0 && boardState[newY][newX])
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }, [board]);

  const mergePiece = useCallback(() => {
    if (!currentPiece) return;

    const newBoard = board.map(row => [...row]);
    for (let y = 0; y < currentPiece.shape.length; y++) {
      for (let x = 0; x < currentPiece.shape[y].length; x++) {
        if (currentPiece.shape[y][x]) {
          const boardY = position.y + y;
          const boardX = position.x + x;
          if (boardY >= 0) {
            newBoard[boardY][boardX] = currentPiece.color;
            // Add particle effect
            setParticles(prev => [...prev, {
              id: particleIdRef.current++,
              x: boardX * BLOCK_SIZE,
              y: boardY * BLOCK_SIZE,
              color: currentPiece.color
            }]);
          }
        }
      }
    }

    // Clear completed lines
    let linesCleared = 0;
    const clearedBoard = newBoard.filter(row => {
      const isFull = row.every(cell => cell !== null);
      if (isFull) linesCleared++;
      return !isFull;
    });

    while (clearedBoard.length < BOARD_HEIGHT) {
      clearedBoard.unshift(Array(BOARD_WIDTH).fill(null));
    }

    setBoard(clearedBoard);

    if (linesCleared > 0) {
      const newCombo = combo + 1;
      setCombo(newCombo);
      const points = [0, 100, 300, 500, 800][linesCleared] * level * (1 + newCombo * 0.5);
      setScore(prev => prev + Math.floor(points));
      setLines(prev => prev + linesCleared);
      setLevel(Math.floor(lines / 10) + 1);
    } else {
      setCombo(0);
    }

    setCanHold(true);
  }, [currentPiece, position, board, level, lines, combo]);

  const calculateGhostPosition = useCallback((piece: Tetromino, pos: Position): Position => {
    let ghostY = pos.y;
    while (!checkCollision(piece, { x: pos.x, y: ghostY + 1 })) {
      ghostY++;
    }
    return { x: pos.x, y: ghostY };
  }, [checkCollision]);

  const calculateAISuggestion = useCallback((piece: Tetromino, currentBoard: (string | null)[][]): {x: number, rotation: number} => {
    let bestScore = -Infinity;
    let bestMove = { x: 0, rotation: 0 };

    for (let rotation = 0; rotation < 4; rotation++) {
      let testPiece = piece;
      for (let r = 0; r < rotation; r++) {
        testPiece = rotatePiece(testPiece);
      }

      for (let x = -2; x < BOARD_WIDTH; x++) {
        let y = 0;
        while (!checkCollision(testPiece, { x, y: y + 1 }, currentBoard)) {
          y++;
        }

        if (!checkCollision(testPiece, { x, y }, currentBoard)) {
          // Calculate heuristic score
          let score = 0;

          // Prefer lower positions
          score += y * 10;

          // Penalize holes
          const testBoard = currentBoard.map(row => [...row]);
          for (let py = 0; py < testPiece.shape.length; py++) {
            for (let px = 0; px < testPiece.shape[py].length; px++) {
              if (testPiece.shape[py][px]) {
                const boardY = y + py;
                const boardX = x + px;
                if (boardY >= 0 && boardY < BOARD_HEIGHT && boardX >= 0 && boardX < BOARD_WIDTH) {
                  testBoard[boardY][boardX] = testPiece.color;
                }
              }
            }
          }

          // Count holes
          let holes = 0;
          for (let col = 0; col < BOARD_WIDTH; col++) {
            let blockFound = false;
            for (let row = 0; row < BOARD_HEIGHT; row++) {
              if (testBoard[row][col]) {
                blockFound = true;
              } else if (blockFound) {
                holes++;
              }
            }
          }
          score -= holes * 50;

          // Reward complete lines
          let completeLines = 0;
          for (let row = 0; row < BOARD_HEIGHT; row++) {
            if (testBoard[row].every(cell => cell !== null)) {
              completeLines++;
            }
          }
          score += completeLines * 100;

          if (score > bestScore) {
            bestScore = score;
            bestMove = { x, rotation };
          }
        }
      }
    }

    return bestMove;
  }, [checkCollision, rotatePiece]);

  const spawnPiece = useCallback(() => {
    if (nextPieces.length === 0) {
      const newPieces = Array(3).fill(null).map(() => createTetromino());
      setNextPieces(newPieces);
      setCurrentPiece(newPieces[0]);
      setNextPieces(prev => prev.slice(1));
    } else {
      setCurrentPiece(nextPieces[0]);
      setNextPieces(prev => {
        const newNext = [...prev.slice(1), createTetromino()];
        return newNext;
      });
    }

    const startPos = { x: Math.floor(BOARD_WIDTH / 2) - 1, y: 0 };
    setPosition(startPos);

    // Check if game over
    if (nextPieces[0] && checkCollision(nextPieces[0], startPos)) {
      setGameOver(true);
      if (gameLoopRef.current) {
        clearInterval(gameLoopRef.current);
      }
    }
  }, [nextPieces, checkCollision, createTetromino]);

  const moveDown = useCallback(() => {
    if (!currentPiece || gameOver || isPaused) return;

    const newPos = { x: position.x, y: position.y + 1 };

    if (checkCollision(currentPiece, newPos)) {
      mergePiece();
      spawnPiece();
    } else {
      setPosition(newPos);
    }
  }, [currentPiece, position, checkCollision, mergePiece, spawnPiece, gameOver, isPaused]);

  const moveHorizontal = useCallback((direction: number) => {
    if (!currentPiece || gameOver || isPaused) return;

    const newPos = { x: position.x + direction, y: position.y };

    if (!checkCollision(currentPiece, newPos)) {
      setPosition(newPos);
    }
  }, [currentPiece, position, checkCollision, gameOver, isPaused]);

  const rotate = useCallback(() => {
    if (!currentPiece || gameOver || isPaused) return;

    const rotated = rotatePiece(currentPiece);

    // Wall kick attempts
    const kicks = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ];

    for (const kick of kicks) {
      const newPos = { x: position.x + kick.x, y: position.y + kick.y };
      if (!checkCollision(rotated, newPos)) {
        setCurrentPiece(rotated);
        setPosition(newPos);
        return;
      }
    }
  }, [currentPiece, position, rotatePiece, checkCollision, gameOver, isPaused]);

  const hardDrop = useCallback(() => {
    if (!currentPiece || gameOver || isPaused) return;

    let newY = position.y;
    while (!checkCollision(currentPiece, { x: position.x, y: newY + 1 })) {
      newY++;
    }

    setPosition({ x: position.x, y: newY });
    setScore(prev => prev + (newY - position.y) * 2);

    setTimeout(() => {
      mergePiece();
      spawnPiece();
    }, 50);
  }, [currentPiece, position, checkCollision, mergePiece, spawnPiece, gameOver, isPaused]);

  const hold = useCallback(() => {
    if (!currentPiece || !canHold || gameOver || isPaused) return;

    if (holdPiece) {
      setCurrentPiece(holdPiece);
      setHoldPiece(currentPiece);
    } else {
      setHoldPiece(currentPiece);
      spawnPiece();
    }

    setPosition({ x: Math.floor(BOARD_WIDTH / 2) - 1, y: 0 });
    setCanHold(false);
  }, [currentPiece, holdPiece, canHold, spawnPiece, gameOver, isPaused]);

  useEffect(() => {
    if (nextPieces.length === 0) {
      const initial = Array(3).fill(null).map(() => createTetromino());
      setNextPieces(initial);
      setCurrentPiece(initial[0]);
      setNextPieces(prev => [...initial.slice(1), createTetromino()]);
    }
  }, []);

  useEffect(() => {
    if (currentPiece) {
      const ghost = calculateGhostPosition(currentPiece, position);
      setGhostPosition(ghost);

      if (gameMode === 'ai-assist') {
        const suggestion = calculateAISuggestion(currentPiece, board);
        setAiSuggestion(suggestion);
      }
    }
  }, [currentPiece, position, gameMode, calculateGhostPosition, calculateAISuggestion, board]);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (gameOver) return;

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          moveHorizontal(-1);
          break;
        case 'ArrowRight':
          e.preventDefault();
          moveHorizontal(1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          moveDown();
          setScore(prev => prev + 1);
          break;
        case 'ArrowUp':
        case ' ':
          e.preventDefault();
          rotate();
          break;
        case 'Shift':
          e.preventDefault();
          hardDrop();
          break;
        case 'c':
        case 'C':
          e.preventDefault();
          hold();
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          setIsPaused(prev => !prev);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [moveHorizontal, moveDown, rotate, hardDrop, hold, gameOver]);

  useEffect(() => {
    if (gameOver || isPaused) return;

    const speed = Math.max(100, 1000 - (level - 1) * 50);
    gameLoopRef.current = setInterval(moveDown, speed);

    return () => {
      if (gameLoopRef.current) {
        clearInterval(gameLoopRef.current);
      }
    };
  }, [moveDown, level, gameOver, isPaused]);

  useEffect(() => {
    if (gameMode === 'time-attack' && !gameOver && !isPaused) {
      const timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            setGameOver(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(timer);
    }
  }, [gameMode, gameOver, isPaused]);

  useEffect(() => {
    const interval = setInterval(() => {
      setParticles(prev => prev.filter(p => Date.now() - p.id < 1000));
    }, 100);

    return () => clearInterval(interval);
  }, []);

  const resetGame = () => {
    setBoard(Array(BOARD_HEIGHT).fill(null).map(() => Array(BOARD_WIDTH).fill(null)));
    setScore(0);
    setLevel(1);
    setLines(0);
    setGameOver(false);
    setIsPaused(false);
    setCombo(0);
    setHoldPiece(null);
    setCanHold(true);
    setTimeLeft(120);
    const initial = Array(3).fill(null).map(() => createTetromino());
    setNextPieces(initial.slice(1));
    setCurrentPiece(initial[0]);
    setPosition({ x: Math.floor(BOARD_WIDTH / 2) - 1, y: 0 });
  };

  const renderPiece = (piece: Tetromino | null, small = false) => {
    if (!piece) return null;
    const size = small ? 15 : BLOCK_SIZE;
    return (
      <div style={{ display: 'inline-block' }}>
        {piece.shape.map((row, y) => (
          <div key={y} style={{ display: 'flex' }}>
            {row.map((cell, x) => (
              <div
                key={x}
                style={{
                  width: size,
                  height: size,
                  backgroundColor: cell ? piece.color : 'transparent',
                  border: cell ? '2px solid rgba(255,255,255,0.3)' : 'none',
                  boxShadow: cell ? `0 0 10px ${piece.color}` : 'none',
                }}
              />
            ))}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '100vh',
      padding: '20px',
      position: 'relative',
    }}>
      {/* Particles */}
      {particles.map(p => (
        <div
          key={p.id}
          style={{
            position: 'absolute',
            left: 400 + p.x,
            top: 50 + p.y,
            width: BLOCK_SIZE,
            height: BLOCK_SIZE,
            backgroundColor: p.color,
            opacity: 0.6,
            animation: 'fadeOut 1s ease-out',
            pointerEvents: 'none',
          }}
        />
      ))}

      <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
        {/* Left Panel */}
        <div style={{
          background: 'rgba(0, 0, 0, 0.8)',
          padding: '20px',
          borderRadius: '15px',
          border: '3px solid rgba(255, 255, 255, 0.2)',
          backdropFilter: 'blur(10px)',
          minWidth: '200px',
        }}>
          <h3 style={{ color: '#fff', marginBottom: '15px', fontSize: '18px' }}>Hold (C)</h3>
          <div style={{
            background: 'rgba(0, 0, 0, 0.5)',
            padding: '15px',
            borderRadius: '10px',
            minHeight: '80px',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}>
            {renderPiece(holdPiece, true)}
          </div>

          <h3 style={{ color: '#fff', margin: '20px 0 15px', fontSize: '18px' }}>Game Mode</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {(['classic', 'time-attack', 'zen', 'ai-assist'] as GameMode[]).map(mode => (
              <button
                key={mode}
                onClick={() => {
                  setGameMode(mode);
                  resetGame();
                }}
                style={{
                  padding: '10px',
                  background: gameMode === mode ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' : 'rgba(255, 255, 255, 0.1)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  transition: 'all 0.3s',
                }}
              >
                {mode.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
              </button>
            ))}
          </div>

          <div style={{ marginTop: '20px', color: '#fff', fontSize: '14px' }}>
            <p><strong>Score:</strong> {score}</p>
            <p><strong>Level:</strong> {level}</p>
            <p><strong>Lines:</strong> {lines}</p>
            {combo > 0 && <p style={{ color: '#f0f000' }}><strong>Combo:</strong> x{combo}</p>}
            {gameMode === 'time-attack' && <p><strong>Time:</strong> {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}</p>}
          </div>
        </div>

        {/* Game Board */}
        <div style={{ position: 'relative' }}>
          <div style={{
            display: 'grid',
            gridTemplateRows: `repeat(${BOARD_HEIGHT}, ${BLOCK_SIZE}px)`,
            gridTemplateColumns: `repeat(${BOARD_WIDTH}, ${BLOCK_SIZE}px)`,
            gap: '1px',
            background: 'rgba(0, 0, 0, 0.9)',
            padding: '10px',
            borderRadius: '15px',
            border: '5px solid rgba(255, 255, 255, 0.3)',
            boxShadow: '0 0 50px rgba(102, 126, 234, 0.5)',
            position: 'relative',
          }}>
            {board.map((row, y) =>
              row.map((cell, x) => {
                let isCurrentPiece = false;
                let isGhost = false;
                let color = cell;

                if (currentPiece) {
                  for (let py = 0; py < currentPiece.shape.length; py++) {
                    for (let px = 0; px < currentPiece.shape[py].length; px++) {
                      if (currentPiece.shape[py][px]) {
                        if (position.x + px === x && position.y + py === y) {
                          isCurrentPiece = true;
                          color = currentPiece.color;
                        }
                        if (ghostPosition && ghostPosition.x + px === x && ghostPosition.y + py === y) {
                          isGhost = true;
                        }
                      }
                    }
                  }
                }

                const bgColor = isCurrentPiece ? color : (isGhost && !cell ? color : (cell || 'rgba(255, 255, 255, 0.05)'));

                return (
                  <div
                    key={`${y}-${x}`}
                    style={{
                      width: BLOCK_SIZE,
                      height: BLOCK_SIZE,
                      backgroundColor: typeof bgColor === 'string' ? bgColor : 'rgba(255, 255, 255, 0.05)',
                      border: (isCurrentPiece || cell) ? '2px solid rgba(255, 255, 255, 0.3)' : '1px solid rgba(255, 255, 255, 0.05)',
                      borderRadius: '3px',
                      opacity: isGhost && !isCurrentPiece ? 0.3 : 1,
                      boxShadow: isCurrentPiece || cell ? `0 0 10px ${color || '#fff'}` : 'none',
                      transition: 'all 0.1s',
                    }}
                  />
                );
              })
            )}
          </div>

          {gameOver && (
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              background: 'rgba(0, 0, 0, 0.95)',
              padding: '30px',
              borderRadius: '15px',
              textAlign: 'center',
              border: '3px solid rgba(255, 255, 255, 0.3)',
            }}>
              <h2 style={{ color: '#f00', marginBottom: '20px', fontSize: '32px' }}>Game Over!</h2>
              <p style={{ color: '#fff', fontSize: '20px', marginBottom: '10px' }}>Score: {score}</p>
              <p style={{ color: '#fff', fontSize: '16px', marginBottom: '20px' }}>Lines: {lines}</p>
              <button
                onClick={resetGame}
                style={{
                  padding: '15px 30px',
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  fontSize: '18px',
                  fontWeight: 'bold',
                }}
              >
                Play Again
              </button>
            </div>
          )}

          {isPaused && (
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              background: 'rgba(0, 0, 0, 0.95)',
              padding: '30px',
              borderRadius: '15px',
              textAlign: 'center',
              border: '3px solid rgba(255, 255, 255, 0.3)',
            }}>
              <h2 style={{ color: '#fff', fontSize: '32px' }}>Paused</h2>
              <p style={{ color: '#aaa', marginTop: '10px' }}>Press P to continue</p>
            </div>
          )}
        </div>

        {/* Right Panel */}
        <div style={{
          background: 'rgba(0, 0, 0, 0.8)',
          padding: '20px',
          borderRadius: '15px',
          border: '3px solid rgba(255, 255, 255, 0.2)',
          backdropFilter: 'blur(10px)',
          minWidth: '200px',
        }}>
          <h3 style={{ color: '#fff', marginBottom: '15px', fontSize: '18px' }}>Next</h3>
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '15px',
          }}>
            {nextPieces.map((piece, i) => (
              <div
                key={i}
                style={{
                  background: 'rgba(0, 0, 0, 0.5)',
                  padding: '15px',
                  borderRadius: '10px',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  minHeight: '60px',
                }}
              >
                {renderPiece(piece, true)}
              </div>
            ))}
          </div>

          {gameMode === 'ai-assist' && aiSuggestion && (
            <div style={{ marginTop: '20px' }}>
              <h3 style={{ color: '#0f0', fontSize: '16px', marginBottom: '10px' }}>AI Suggestion</h3>
              <div style={{
                background: 'rgba(0, 255, 0, 0.1)',
                padding: '15px',
                borderRadius: '10px',
                color: '#0f0',
                fontSize: '14px',
              }}>
                <p>Position: {aiSuggestion.x}</p>
                <p>Rotations: {aiSuggestion.rotation}</p>
              </div>
            </div>
          )}

          <div style={{ marginTop: '20px', color: '#aaa', fontSize: '12px' }}>
            <h4 style={{ color: '#fff', marginBottom: '10px' }}>Controls</h4>
            <p>← → : Move</p>
            <p>↑ / Space: Rotate</p>
            <p>↓ : Soft Drop</p>
            <p>Shift: Hard Drop</p>
            <p>C: Hold</p>
            <p>P: Pause</p>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes fadeOut {
          from {
            transform: translateY(0);
            opacity: 0.6;
          }
          to {
            transform: translateY(-50px);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
