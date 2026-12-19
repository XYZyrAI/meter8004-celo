// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IERC20Minimal
 * @notice Minimal ERC-20 interface for USDm (Mento Dollar, 18 decimals) and compatible tokens
 *         such as USDC (6 decimals).
 * @dev {Meter8004Settlement} interacts via OpenZeppelin `SafeERC20` so both bool-returning
 *      and void-returning tokens are handled safely.
 */
interface IERC20Minimal {
    /**
     * @notice Returns the token decimals.
     */
    function decimals() external view returns (uint8);

    /**
     * @notice Returns the token symbol.
     */
    function symbol() external view returns (string memory);

    /**
     * @notice Returns the token balance of `account`.
     */
    function balanceOf(address account) external view returns (uint256);

    /**
     * @notice Returns the remaining allowance `spender` can pull from `owner`.
     */
    function allowance(address owner, address spender) external view returns (uint256);

    /**
     * @notice Transfers `amount` tokens from `from` to `to` using allowance.
     */
    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    /**
     * @notice Transfers `amount` tokens from caller to `to`.
     */
    function transfer(address to, uint256 amount) external returns (bool);

    /**
     * @notice Approves `spender` to spend `amount` tokens on caller's behalf.
     */
    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title IERC20PermitMinimal
 * @notice Minimal EIP-2612 permit interface supported by Mento USDm (`StableTokenV3`)
 *         and Circle USDC on Celo Mainnet (42220) and Celo Sepolia (11142220).
 * @dev Note: Mento USDm does NOT implement EIP-3009 (`transferWithAuthorization`);
 *      EIP-2612 `permit` enables single-transaction gasless/facilitated settlement
 *      through {Meter8004Settlement}.
 */
interface IERC20PermitMinimal {
    /**
     * @notice Sets `value` as the allowance of `spender` over `owner`'s tokens via EIP-712 signature.
     */
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    /**
     * @notice Returns the current EIP-2612 nonce for `owner`.
     */
    function nonces(address owner) external view returns (uint256);

    /**
     * @notice Returns the token's EIP-712 domain separator.
     */
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}
